// Les dates qu'Elio connaît d'office : fêtes (mères, pères, Saint-Valentin…), jours fériés et vacances scolaires,
// selon le pays, le canton ou la zone, et si la personne étudie. Pur, sans IA ni réseau.
// Les fêtes et les jours fériés se calculent pour n'importe quelle année ; les vacances viennent de lib/school-holidays.ts.

import { z } from "zod";
import { CANTONS, FRENCH_ZONES, schoolPeriods } from "./school-holidays";
import { addDays } from "./time";

export const COUNTRIES = ["CH", "FR", "BE", "LU", "XX"] as const;
export type Country = (typeof COUNTRIES)[number];

/** Où vit la personne. `area` : canton (CH) ou zone scolaire (FR). « XX » : ailleurs. */
export const Region = z
  .object({
    country: z.enum(COUNTRIES, "Pays inconnu"),
    area: z.string().nullable(),
    student: z.boolean(),
  })
  .strict()
  .refine((r) => r.area === null || (r.country === "CH" && CANTONS.includes(r.area)) || (r.country === "FR" && FRENCH_ZONES.includes(r.area)), "Canton ou zone inconnu");
export type Region = z.infer<typeof Region>;

export type DateKind = "fete" | "ferie" | "vacances";
/** `key` : la fête (« meres ») ; stable d'une année à l'autre, l'app s'en sert pour couper un rappel. */
export type ImportantDate = { kind: DateKind; key: string; title: string; start: string; end: string };

const BY_ZONE: Record<string, Country> = { "Europe/Zurich": "CH", "Europe/Paris": "FR", "Europe/Brussels": "BE", "Europe/Luxembourg": "LU" };

/** La région enregistrée ; à défaut, le pays deviné par le fuseau, sans canton ni études. */
export function regionOf(settings: Record<string, unknown>, timezone: string | null): Region {
  const saved = Region.safeParse(settings.region);
  return saved.success ? saved.data : { country: BY_ZONE[timezone ?? ""] ?? "XX", area: null, student: false };
}

const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** Le n-ième `day` (0 = dimanche) du mois ; n = -1 : le dernier. */
function nth(y: number, m: number, day: number, n: number): string {
  if (n < 0) {
    const last = iso(y, m + 1, 0);
    return addDays(last, -((weekday(last) - day + 7) % 7));
  }
  const first = iso(y, m, 1);
  return addDays(first, ((day - weekday(first) + 7) % 7) + 7 * (n - 1));
}

/** Dimanche de Pâques (calendrier grégorien, algorithme de Meeus). */
export function easter(y: number): string {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return iso(y, Math.floor(n / 31), (n % 31) + 1);
}

type Day = { key: string; title: string; date: string };

function celebrations(y: number, { country, area }: Region): Day[] {
  const out: Day[] = [
    { key: "valentin", title: "Saint-Valentin", date: iso(y, 2, 14) },
    { key: "paques", title: "Pâques", date: easter(y) },
    { key: "halloween", title: "Halloween", date: iso(y, 10, 31) },
    { key: "noel", title: "Noël", date: iso(y, 12, 25) },
    { key: "nouvelan", title: "Réveillon du Nouvel An", date: iso(y, 12, 31) },
  ];
  const mothers = (date: string) => out.push({ key: "meres", title: "Fête des mères", date });
  const fathers = (date: string) => out.push({ key: "peres", title: "Fête des pères", date });
  if (country === "CH") {
    mothers(nth(y, 5, 0, 2));
    fathers(area === "TI" ? iso(y, 3, 19) : nth(y, 6, 0, 1));
  } else if (country === "FR") {
    const last = nth(y, 5, 0, -1);
    // Si c'est la Pentecôte, la fête passe au premier dimanche de juin.
    mothers(last === addDays(easter(y), 49) ? addDays(last, 7) : last);
    fathers(nth(y, 6, 0, 3));
    out.push({ key: "grandmeres", title: "Fête des grands-mères", date: nth(y, 3, 0, 1) });
  } else if (country === "BE") {
    mothers(nth(y, 5, 0, 2));
    fathers(nth(y, 6, 0, 2));
  } else if (country === "LU") {
    mothers(nth(y, 6, 0, 2));
    fathers(nth(y, 10, 0, 1));
  }
  return out;
}

const list = (s: string) => s.split(" ");
const ALL = CANTONS;
const except = (s: string) => ALL.filter((c) => !list(s).includes(c));
const CATHOLIC = "LU UR SZ OW NW ZG FR SO AI TI VS JU";

/**
 * Jours fériés de tout le canton, ou de presque tout (FR sans quelques communes du Lac, SO sans le Bucheggberg).
 * Un jour férié dans une partie seulement d'un canton (AG, GR…) n'y est pas.
 */
const CH_DAYS: { title: string; date: (y: number) => string; cantons: string[] }[] = [
  { title: "Nouvel An", date: (y) => iso(y, 1, 1), cantons: ALL },
  { title: "2 janvier", date: (y) => iso(y, 1, 2), cantons: list("BE LU OW NW GL ZG FR SO SH SG TG VD VS JU") },
  { title: "Épiphanie", date: (y) => iso(y, 1, 6), cantons: list("UR SZ TI") },
  { title: "Instauration de la République", date: (y) => iso(y, 3, 1), cantons: ["NE"] },
  { title: "Saint-Joseph", date: (y) => iso(y, 3, 19), cantons: list("UR SZ NW TI VS") },
  { title: "Vendredi saint", date: (y) => addDays(easter(y), -2), cantons: except("TI VS") },
  { title: "Lundi de Pâques", date: (y) => addDays(easter(y), 1), cantons: except("AG NE") },
  { title: "Fête du travail", date: (y) => iso(y, 5, 1), cantons: list("ZH BS BL SH TG TI NE JU") },
  { title: "Ascension", date: (y) => addDays(easter(y), 39), cantons: ALL },
  { title: "Lundi de Pentecôte", date: (y) => addDays(easter(y), 50), cantons: except("AG NE") },
  { title: "Fête-Dieu", date: (y) => addDays(easter(y), 60), cantons: list(CATHOLIC) },
  { title: "Commémoration du plébiscite", date: (y) => iso(y, 6, 23), cantons: ["JU"] },
  { title: "Saints Pierre et Paul", date: (y) => iso(y, 6, 29), cantons: ["TI"] },
  { title: "Fête nationale", date: (y) => iso(y, 8, 1), cantons: ALL },
  { title: "Assomption", date: (y) => iso(y, 8, 15), cantons: list(CATHOLIC) },
  // Le jeudi qui suit le premier dimanche de septembre.
  { title: "Jeûne genevois", date: (y) => addDays(nth(y, 9, 0, 1), 4), cantons: ["GE"] },
  { title: "Lundi du Jeûne fédéral", date: (y) => addDays(nth(y, 9, 0, 3), 1), cantons: ["VD"] },
  { title: "Saint Nicolas de Flüe", date: (y) => iso(y, 9, 25), cantons: ["OW"] },
  { title: "Toussaint", date: (y) => iso(y, 11, 1), cantons: [...list(CATHOLIC), "GL", "SG"] },
  { title: "Immaculée Conception", date: (y) => iso(y, 12, 8), cantons: list("LU UR SZ OW NW ZG FR AI TI VS") },
  { title: "Noël", date: (y) => iso(y, 12, 25), cantons: ALL },
  { title: "Saint-Étienne", date: (y) => iso(y, 12, 26), cantons: except("AG VD NE GE JU") },
  { title: "Restauration de la République", date: (y) => iso(y, 12, 31), cantons: ["GE"] },
];

function publicHolidays(y: number, { country, area }: Region): Day[] {
  const E = easter(y);
  const day = (title: string, date: string): Day => ({ key: "feries", title, date });
  // Canton pas choisi : seulement ce qui est férié partout.
  if (country === "CH") return CH_DAYS.filter((d) => (area ? d.cantons.includes(area) : d.cantons === ALL)).map((d) => day(d.title, d.date(y)));
  if (country === "XX") return [];
  const common = [
    day("Nouvel An", iso(y, 1, 1)),
    day("Lundi de Pâques", addDays(E, 1)),
    day("Fête du travail", iso(y, 5, 1)),
    day("Ascension", addDays(E, 39)),
    day("Lundi de Pentecôte", addDays(E, 50)),
    day("Assomption", iso(y, 8, 15)),
    day("Toussaint", iso(y, 11, 1)),
    day("Noël", iso(y, 12, 25)),
  ];
  if (country === "FR") return [...common, day("Victoire de 1945", iso(y, 5, 8)), day("Fête nationale", iso(y, 7, 14)), day("Armistice", iso(y, 11, 11))];
  if (country === "BE") return [...common, day("Fête nationale", iso(y, 7, 21)), day("Armistice", iso(y, 11, 11))];
  return [...common, day("Journée de l'Europe", iso(y, 5, 9)), day("Fête nationale", iso(y, 6, 23)), day("Saint-Étienne", iso(y, 12, 26))];
}

const SCHOOL_TITLES = {
  hiver: "Vacances d'hiver",
  printemps: "Vacances de printemps",
  ascension: "Pont de l'Ascension",
  ete: "Vacances d'été",
  automne: "Vacances d'automne",
  toussaint: "Vacances de la Toussaint",
  noel: "Vacances de Noël",
} as const;

function school(region: Region): ImportantDate[] {
  return schoolPeriods(region.country, region.area).map(({ name, start, end }) => ({
    kind: "vacances",
    key: "vacances",
    // La semaine de sport tombe en mars à Neuchâtel, Uri et Schwyz.
    title: name === "fevrier" ? (start.slice(5) >= "02-27" ? "Vacances de mars" : "Vacances de février") : SCHOOL_TITLES[name],
    start,
    end,
  }));
}

/** Tout ce qui touche la période [from, to], dans l'ordre. Les vacances scolaires seulement pour qui étudie. */
export function importantDates(region: Region, from: string, to: string): ImportantDate[] {
  const out: ImportantDate[] = region.student ? school(region) : [];
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
    for (const [kind, days] of [["fete", celebrations(y, region)], ["ferie", publicHolidays(y, region)]] as const) {
      out.push(...days.map(({ key, title, date }) => ({ kind, key, title, start: date, end: date })));
    }
  }
  return out.filter((d) => d.end >= from && d.start <= to).sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
}

/** Pour Claude : les dates des mois à venir, pour comprendre « pendant les vacances de mars » ou « à la fête des mères ». */
export function datesBlock(settings: Record<string, unknown>, timezone: string | null, today: string): string {
  const region = regionOf(settings, timezone);
  // Les vacances du canton servent aussi à qui n'étudie pas (parents, projets à plusieurs).
  const dates = importantDates({ ...region, student: true }, today, addDays(today, 200)).filter((d) => d.kind !== "ferie");
  if (!settings.region || !dates.length) return "";
  return `Fêtes et vacances scolaires à venir : ${dates.map((d) => `${d.title} ${d.start === d.end ? `le ${d.start}` : `du ${d.start} au ${d.end}`}`).join(" ; ")}.`;
}
