// Lit directement le lien iCal HyperPlanning de l'utilisateur : toujours à jour, sans attendre la synchro Google.

import ical from "node-ical";
import type { Busy } from "./planner";
import { safeFetch, UnsafeUrl } from "./safeFetch";

/** Délai maximal de lecture du flux iCal (connexion et contenu compris) : au-delà, on planifie sans les cours. */
export const SCHOOL_TIMEOUT_MS = 10_000;

/**
 * Les cours entre `from` et `to`. Lève une erreur si le flux ne répond pas à temps, renvoie une erreur
 * ou n'est pas un iCal lisible : à l'appelant de continuer sans les cours (voir `loadBusy`).
 */
export async function listSchool(url: string | null, from: number, to: number): Promise<Busy[]> {
  if (!url) return [];
  const res = await safeFetch(url, { signal: AbortSignal.timeout(SCHOOL_TIMEOUT_MS), headers: { accept: "text/calendar" } });
  if (!res.ok) throw new Error(`HyperPlanning a répondu ${res.status}`);
  const text = await res.text();
  if (!looksLikeIcal(text)) throw new Error("HyperPlanning n'a pas renvoyé un agenda iCal");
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

/**
 * Vérifie qu'un lien HyperPlanning se lit bien en iCal avant de l'enregistrer.
 * Renvoie un message d'erreur clair pour l'utilisateur, ou null si tout va bien.
 */
export async function checkIcalUrl(url: string): Promise<string | null> {
  let res: Response;
  try {
    res = await safeFetch(url, { signal: AbortSignal.timeout(10_000), headers: { accept: "text/calendar" } });
  } catch (err) {
    if (err instanceof UnsafeUrl) return "Ce lien ne pointe pas vers un site public. Copie le lien iCal donné par HyperPlanning.";
    return "Impossible d'ouvrir ce lien HyperPlanning. Vérifie qu'il est complet et réessaie.";
  }
  if (!res.ok) return `HyperPlanning a répondu ${res.status} : le lien a peut-être expiré. Copie à nouveau le lien iCal depuis HyperPlanning.`;
  const text = await res.text();
  if (!looksLikeIcal(text)) {
    return "Ce lien ne renvoie pas un agenda iCal. Dans HyperPlanning, choisis « Exporter > iCal » et copie ce lien-là.";
  }
  try {
    await ical.async.parseICS(text);
  } catch {
    return "L'agenda HyperPlanning est illisible. Copie à nouveau le lien iCal et réessaie.";
  }
  return null;
}
