// Lit directement le lien iCal HyperPlanning de l'utilisateur : toujours à jour, sans attendre la synchro Google.

import ical from "node-ical";
import type { Busy } from "./planner";

export async function listSchool(url: string | null, from: number, to: number): Promise<Busy[]> {
  if (!url) return [];
  const data = await ical.async.fromURL(url);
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
