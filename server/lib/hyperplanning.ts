// Lit directement un lien iCal de l'utilisateur (HyperPlanning, Moodle, club…, ELIO-52) : toujours à jour, sans attendre la synchro Google.

import ical from "node-ical";
import type { Busy } from "./planner";
import { safeFetch, UnsafeUrl } from "./safeFetch";

/** Délai maximal de lecture d'un flux iCal (connexion et contenu compris) : au-delà, on planifie sans lui. */
export const SCHOOL_TIMEOUT_MS = 10_000;

/**
 * Les événements d'un flux iCal entre `from` et `to`. Lève une erreur si le flux ne répond pas à temps, renvoie une
 * erreur ou n'est pas un iCal lisible : à l'appelant de continuer sans lui (voir `readFeeds`).
 */
export async function listSchool(url: string | null, from: number, to: number): Promise<Busy[]> {
  if (!url) return [];
  const res = await safeFetch(url, { signal: AbortSignal.timeout(SCHOOL_TIMEOUT_MS), headers: { accept: "text/calendar" } });
  if (!res.ok) throw new Error(`le flux iCal a répondu ${res.status}`);
  const text = await res.text();
  if (!looksLikeIcal(text)) throw new Error("le flux n'a pas renvoyé un agenda iCal");
  const data = await ical.async.parseICS(text);
  const out: Busy[] = [];
  for (const [key, item] of Object.entries(data)) {
    if (!item || item.type !== "VEVENT") continue;
    const start = item.start ? new Date(item.start as Date).getTime() : NaN;
    const end = item.end ? new Date(item.end as Date).getTime() : NaN;
    if (Number.isNaN(start) || Number.isNaN(end)) continue;
    if (end <= from || start >= to) continue;
    const summary = typeof item.summary === "string" ? item.summary : String(item.summary ?? "Cours");
    out.push({ id: `hp:${item.uid ?? key}`, title: summary, kind: "school", start, end });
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
