// Lit directement un lien iCal de l'utilisateur (HyperPlanning, Moodle, club…, ELIO-52) : toujours à jour, sans attendre la synchro Google.

import ical, { type CalendarResponse, type VEvent } from "node-ical";
import type { Busy } from "./planner";
import { safeFetch, UnsafeUrl } from "./safeFetch";
import { localToMs, TZ } from "./time";

/** Délai maximal de lecture d'un flux iCal (connexion et contenu compris) : au-delà, on planifie sans lui. */
export const SCHOOL_TIMEOUT_MS = 10_000;

const DAY = 86_400_000;

/**
 * Les événements d'un flux iCal entre `from` et `to`. Lève une erreur si le flux ne répond pas à temps, renvoie une
 * erreur ou n'est pas un iCal lisible : à l'appelant de continuer sans lui (voir `readFeeds`).
 * `tz` : fuseau des heures « flottantes » (sans TZID ni Z), celui de l'utilisateur ; Europe/Zurich par défaut.
 */
export async function listSchool(url: string | null, from: number, to: number, tz = TZ): Promise<Busy[]> {
  if (!url) return [];
  const res = await safeFetch(url, { signal: AbortSignal.timeout(SCHOOL_TIMEOUT_MS), headers: { accept: "text/calendar" } });
  if (!res.ok) throw new Error(`le flux iCal a répondu ${res.status}`);
  const text = await res.text();
  if (!looksLikeIcal(text)) throw new Error("le flux n'a pas renvoyé un agenda iCal");
  return busyFromIcs(await ical.async.parseICS(text), from, to, tz);
}

/** Heure flottante (sans fuseau) : node-ical la lit dans le fuseau du serveur, on la relit dans celui de l'utilisateur. */
function instant(d: Date & { tz?: string }, tz: string): number {
  if (d.tz) return d.getTime();
  const pad = (n: number) => String(n).padStart(2, "0");
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return localToMs(date, `${pad(d.getHours())}:${pad(d.getMinutes())}`, tz) + d.getSeconds() * 1000;
}

/** N'occupe pas l'agenda : marqué disponible (TRANSP:TRANSPARENT) ou annulé. */
const isFree = (e: VEvent) => String(e.transparency ?? "").toUpperCase() === "TRANSPARENT" || String(e.status ?? "").toUpperCase() === "CANCELLED";

/**
 * Créneaux occupés d'un calendrier déjà lu, entre `from` et `to`. Les répétitions (RRULE, EXDATE, RECURRENCE-ID) sont
 * déroulées : chaque occurrence a son propre id. Les journées entières et les événements « disponibles » ne bloquent pas
 * (comme pour les agendas reliés, voir /aide).
 */
export function busyFromIcs(data: CalendarResponse, from: number, to: number, tz = TZ): Busy[] {
  const out: Busy[] = [];
  const events = Object.entries(data).filter((e): e is [string, VEvent] => e[1]?.type === "VEVENT");
  // Séries présentes dans le flux : leurs occurrences modifiées (RECURRENCE-ID) sont lues avec elles, dans `recurrences`.
  const series = new Set(events.filter(([, e]) => e.rrule && !e.recurrenceid).map(([key, e]) => e.uid ?? key));
  for (const [key, item] of events) {
    // Une occurrence seule, sans sa série (invitation à une seule séance), est lue comme un événement simple.
    if (item.recurrenceid && series.has(item.uid ?? key)) continue;
    let instances;
    try {
      // Marge d'un jour : une heure flottante peut encore bouger de quelques heures une fois remise dans `tz`.
      instances = ical.expandRecurringEvent(item, { from: new Date(from - DAY), to: new Date(to + DAY), expandOngoing: true });
    } catch (err) {
      // Une règle aberrante (trop d'occurrences) ne fait pas perdre le reste du flux.
      console.error("iCal : répétition ignorée", (err as Error).message);
      continue;
    }
    const uid = item.uid ?? key;
    for (const x of instances) {
      if (x.isFullDay || isFree(x.event)) continue;
      const start = instant(x.start, tz);
      const end = instant(x.end, tz);
      if (Number.isNaN(start) || Number.isNaN(end) || end <= from || start >= to) continue;
      const summary = typeof x.summary === "string" ? x.summary : String((x.summary as { val?: string } | undefined)?.val ?? "Cours");
      // Occurrence d'une répétition : son début d'origine (RECURRENCE-ID pour une occurrence déplacée) la distingue.
      const original = x.event.recurrenceid ?? x.start;
      const id = x.isRecurring || x.isOverride || x.event.recurrenceid ? `hp:${uid}:${new Date(instant(original, tz)).toISOString()}` : `hp:${uid}`;
      out.push({ id, title: summary, kind: "school", start, end });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** Vrai si le texte ressemble à un calendrier iCal (au moins l'en-tête VCALENDAR). */
export function looksLikeIcal(text: string): boolean {
  return /^\s*BEGIN:VCALENDAR/i.test(text) && /END:VCALENDAR\s*$/i.test(text);
}

/** Messages de checkIcalUrl : ceux du lien HyperPlanning (profil, introduction), ou ceux d'un lien iCal quelconque. */
const CHECK_TEXTS = {
  hyperplanning: {
    unsafe: "Ce lien ne pointe pas vers un site public. Copie le lien iCal donné par HyperPlanning.",
    unreachable: "Impossible d'ouvrir ce lien HyperPlanning. Vérifie qu'il est complet et réessaie.",
    status: (s: number) => `HyperPlanning a répondu ${s} : le lien a peut-être expiré. Copie à nouveau le lien iCal depuis HyperPlanning.`,
    notIcal: "Ce lien ne renvoie pas un agenda iCal. Dans HyperPlanning, choisis « Exporter > iCal » et copie ce lien-là.",
    unreadable: "L'agenda HyperPlanning est illisible. Copie à nouveau le lien iCal et réessaie.",
  },
  ical: {
    unsafe: "Ce lien ne pointe pas vers un site public. Copie le lien iCal (ou « lien d'abonnement ») donné par le site.",
    unreachable: "Impossible d'ouvrir ce lien. Vérifie qu'il est complet et réessaie.",
    status: (s: number) => `Le site a répondu ${s} : le lien a peut-être expiré. Copie à nouveau le lien iCal.`,
    notIcal: "Ce lien ne renvoie pas un agenda iCal. Cherche l'option « Exporter », « iCal » ou « S'abonner » et copie ce lien-là.",
    unreadable: "Cet agenda iCal est illisible. Copie à nouveau le lien et réessaie.",
  },
};

/**
 * Vérifie qu'un lien se lit bien en iCal avant de l'enregistrer.
 * Renvoie un message d'erreur clair pour l'utilisateur, ou null si tout va bien.
 */
export async function checkIcalUrl(url: string, kind: keyof typeof CHECK_TEXTS = "hyperplanning"): Promise<string | null> {
  const t = CHECK_TEXTS[kind];
  let res: Response;
  try {
    res = await safeFetch(url, { signal: AbortSignal.timeout(10_000), headers: { accept: "text/calendar" } });
  } catch (err) {
    return err instanceof UnsafeUrl ? t.unsafe : t.unreachable;
  }
  if (!res.ok) return t.status(res.status);
  const text = await res.text();
  if (!looksLikeIcal(text)) return t.notIcal;
  try {
    await ical.async.parseICS(text);
  } catch {
    return t.unreadable;
  }
  return null;
}
