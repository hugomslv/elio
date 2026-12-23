// Les dates qu'Elio connaît d'office (GET /api/dates, calculées dans server/lib/dates.ts) : fêtes, jours fériés et
// vacances scolaires. Ici, logique pure : quand prévenir, avec quels mots, et quoi montrer dans l'agenda.
// Les notifs sont posées sur le téléphone par lib/nudges.tsx, avec les notifs « Hey boss ».

import { addDaysIso, shortDay } from "./agenda";
import { daysUntilBirthday } from "./format";
import { isQuiet, NUDGE_PREFIX, zonedMs, type Nudge, type NudgePrefs } from "./nudgeLogic";
import type { Person, Region } from "./types";
import { zonedClock } from "./widgetData";

export type ImportantDate = { kind: "fete" | "ferie" | "vacances"; key: string; title: string; start: string; end: string };
export type DatesReply = { region: Region; dates: ImportantDate[] };

export const datesKey = (userId: string) => `elio.dates.${userId}`;

/** Dernières dates reçues, gardées sur le téléphone : hors ligne, les rappels ne disparaissent pas. */
export function parseDates(raw: string | null): ImportantDate[] | null {
  try {
    const saved = JSON.parse(raw ?? "null");
    return Array.isArray(saved) ? saved : null;
  } catch {
    return null;
  }
}

/** Heure des rappels : ni au réveil, ni trop tard pour s'en occuper le jour même. */
export const DATES_TIME = "10:00";

/** « 09.05 », comme dans les rappels d'anniversaire du serveur. */
const short = (date: string) => `${date.slice(8)}.${date.slice(5, 7)}`;
const IN_DAYS: Record<number, string> = { 3: "dans 3 jours", 7: "dans 1 semaine", 14: "dans 2 semaines" };

type Reminder = { before: number; title: string; body: string };

/** Les rappels d'une fête : ce qui demande un cadeau est annoncé à temps pour s'en occuper. */
function celebrationReminders({ key, title, start }: ImportantDate): Reminder[] {
  const ahead = (before: number, body: string): Reminder => ({ before, title: `${title} ${IN_DAYS[before]}`, body });
  const on = `C'est le ${short(start)}.`;
  switch (key) {
    case "meres":
    case "peres":
    case "grandmeres":
      return [
        ahead(7, `${on} Tu veux lui préparer quelque chose ?`),
        { before: 0, title: `C'est la ${title.charAt(0).toLowerCase()}${title.slice(1)}`, body: "Un appel ou un message, et c'est fait." },
      ];
    case "valentin":
      return [ahead(7, `${on} Tu veux prévoir quelque chose ?`), { before: 0, title: "C'est la Saint-Valentin", body: "Un petit message, et c'est fait." }];
    case "noel":
      return [ahead(14, `${on} Tes cadeaux sont prêts ?`), ahead(3, "Il te manque un cadeau ?")];
    case "nouvelan":
      return [ahead(7, `${on} Tu sais déjà ce que tu fais ?`)];
    default:
      return [ahead(7, `${on} Tu veux prévoir quelque chose ?`)];
  }
}

const isSunday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() === 0;
const DAY_NAMES = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];

export type DateNudgeInput = {
  dates: ImportantDate[];
  /** Vide si le serveur envoie déjà les anniversaires à ce téléphone. */
  people: Pick<Person, "id" | "name" | "birthday">[];
  now: number;
  tz?: string | null;
  prefs: NudgePrefs;
};

/** Les rappels des dates importantes et des anniversaires, dans l'ordre. */
export function dateNudges({ dates, people, now, tz, prefs }: DateNudgeInput): Nudge[] {
  if (!prefs.on) return [];
  const out: Nudge[] = [];
  const time = isQuiet(DATES_TIME, prefs.quietFrom, prefs.quietTo) ? prefs.quietTo : DATES_TIME;
  const add = (id: string, date: string, title: string, body: string, url = "/") => {
    const at = zonedMs(date, time, tz);
    if (at > now) out.push({ id: `${NUDGE_PREFIX}date.${id}`, at, title, body, url });
  };

  if (prefs.dates) {
    const closed = new Set(dates.filter((d) => d.kind === "ferie").map((d) => d.start));
    for (const d of dates) {
      if (prefs.datesOff.includes(d.key)) continue;
      const id = `${d.key}.${d.start}`;
      if (d.kind === "fete") {
        for (const r of celebrationReminders(d)) add(`${id}.${r.before}`, addDaysIso(d.start, -r.before), r.title, r.body);
      } else if (d.kind === "vacances") {
        const { title, start, end } = d;
        add(`${id}.7`, addDaysIso(start, -7), `${title} dans 1 semaine`, `Du ${short(start)} au ${short(end)}. Tu veux prévoir quelque chose ?`);
        add(`${id}.end`, end, "Demain, c'est la reprise", `${title} : c'est le dernier jour. Prépare tes affaires.`);
      } else if (!isSunday(d.start)) {
        // Le dernier jour où les magasins sont ouverts : le samedi pour un lundi férié.
        let eve = addDaysIso(d.start, -1);
        while (isSunday(eve) || closed.has(eve)) eve = addDaysIso(eve, -1);
        const day = eve === addDaysIso(d.start, -1) ? "Demain" : DAY_NAMES[new Date(`${d.start}T00:00:00Z`).getUTCDay()];
        add(id, eve, `${day}, c'est férié`, `${d.title}. Pense à faire tes courses avant.`);
      }
    }
  }

  // Mêmes mots que le serveur (server/lib/routines.ts), pour les téléphones qui n'ont pas ses notifications.
  const today = zonedClock(new Date(now), tz).date;
  for (const p of people) {
    const n = p.birthday ? daysUntilBirthday(p.birthday, today) : Number.POSITIVE_INFINITY;
    if (!Number.isFinite(n)) continue;
    const day = addDaysIso(today, n);
    add(`birthday.${p.id}.14`, addDaysIso(day, -14), `Anniversaire de ${p.name} dans 2 semaines`, `C'est le ${short(day)}. Tu veux lui préparer quelque chose ?`, "/people");
    add(`birthday.${p.id}.0`, day, `Anniversaire de ${p.name}`, `C'est l'anniversaire de ${p.name} aujourd'hui.`, "/people");
  }
  return out.sort((a, b) => a.at - b.at);
}

export type DateMark = { id: string; kind: ImportantDate["kind"]; title: string; when: string };

/** Ce qui tombe entre deux jours, pour l'agenda. Noël est une fête et un jour férié : une seule ligne. */
export function marksBetween(dates: ImportantDate[], from: string, to: string): DateMark[] {
  const seen = new Set<string>();
  return dates
    .filter((d) => d.start <= to && d.end >= from)
    .filter((d) => {
      const id = `${d.title}.${d.start}`;
      return !seen.has(id) && !!seen.add(id);
    })
    .map((d) => ({
      id: `${d.title}.${d.start}`,
      kind: d.kind,
      title: d.title,
      when: d.start === d.end ? shortDay(d.start) : `${short(d.start)} au ${short(d.end)}`,
    }));
}

/** Les rappels qu'on peut couper un par un : chaque fête connue dans ce pays, puis les fériés et les vacances. */
export function reminderKinds(dates: ImportantDate[]): { key: string; label: string }[] {
  const out = new Map<string, string>();
  for (const d of dates) if (d.kind === "fete" && !out.has(d.key)) out.set(d.key, d.key === "nouvelan" ? "Nouvel An" : d.title);
  if (dates.some((d) => d.kind === "ferie")) out.set("feries", "Jours fériés");
  if (dates.some((d) => d.kind === "vacances")) out.set("vacances", "Vacances scolaires");
  return [...out].map(([key, label]) => ({ key, label }));
}

// ---------- Où tu habites ----------

export const COUNTRIES: { value: Region["country"]; label: string }[] = [
  { value: "CH", label: "Suisse" },
  { value: "FR", label: "France" },
  { value: "BE", label: "Belgique" },
  { value: "LU", label: "Luxembourg" },
  { value: "XX", label: "Ailleurs" },
];

const area = (value: string, label: string) => ({ value, label });
/** Les cantons romands d'abord, comme l'app est en français, puis les autres par ordre alphabétique. */
export const AREAS: Partial<Record<Region["country"], { label: string; options: { value: string; label: string }[] }>> = {
  CH: {
    label: "Ton canton",
    options: [
      area("FR", "Fribourg"), area("GE", "Genève"), area("JU", "Jura"), area("NE", "Neuchâtel"), area("VS", "Valais"), area("VD", "Vaud"),
      area("AI", "Appenzell RI"), area("AR", "Appenzell RE"), area("AG", "Argovie"), area("BL", "Bâle-Campagne"), area("BS", "Bâle-Ville"),
      area("BE", "Berne"), area("GL", "Glaris"), area("GR", "Grisons"), area("LU", "Lucerne"), area("NW", "Nidwald"), area("OW", "Obwald"),
      area("SG", "Saint-Gall"), area("SH", "Schaffhouse"), area("SZ", "Schwytz"), area("SO", "Soleure"), area("TI", "Tessin"),
      area("TG", "Thurgovie"), area("UR", "Uri"), area("ZG", "Zoug"), area("ZH", "Zurich"),
    ],
  },
  FR: {
    label: "Ta zone scolaire",
    options: [area("A", "Zone A : Lyon, Bordeaux…"), area("B", "Zone B : Marseille, Lille…"), area("C", "Zone C : Paris, Toulouse…")],
  },
};

const COUNTRY_BY_ZONE: Record<string, Region["country"]> = { "Europe/Zurich": "CH", "Europe/Paris": "FR", "Europe/Brussels": "BE", "Europe/Luxembourg": "LU" };

/** Réponse proposée au départ : le pays du fuseau, rien d'autre. */
export const guessRegion = (timezone: string | null | undefined): Region => ({ country: COUNTRY_BY_ZONE[timezone ?? ""] ?? "CH", area: null, student: false });

/** « Vaud », pour la ligne des réglages ; null tant que rien n'est choisi. */
export function regionLabel(region: Region | undefined): string | null {
  if (!region) return null;
  const place = AREAS[region.country]?.options.find((o) => o.value === region.area)?.label.split(" :")[0];
  return place ?? COUNTRIES.find((c) => c.value === region.country)?.label ?? null;
}
