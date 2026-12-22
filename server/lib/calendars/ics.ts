// Fichiers iCalendar (RFC 5545) : écrire un événement d'Elio et lire ce qui occupe un agenda CalDAV.
// Pur : aucun réseau. Les heures sont écrites en UTC (suffixe Z), sans bloc VTIMEZONE à maintenir.

import ical, { type CalendarResponse, type VEvent as IcalEvent } from "node-ical";
import type { CalendarBusy, EventInput } from "./types";

/** Propriété ics qui porte l'id de la tâche d'Elio (node-ical la lit sans le préfixe X-). */
const TASK_PROP = "X-ELIO-TASK";

/** Fin des uid des événements créés par Elio (caldav.ts). */
export const ELIO_UID = "@elio";

/** Uid exact d'un rendez-vous créé par Elio : un UUID aléatoire suivi de « @elio » (caldav.ts). */
const ELIO_UID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}@elio$/i;

/**
 * Rendez-vous créé par Elio ? N'importe qui peut envoyer une invitation dont l'uid finit par « @elio » : on exige
 * donc l'uid exact d'Elio ET aucun organisateur ni participant (Elio n'en met jamais, une invitation en a toujours).
 */
export function isElioEvent(uid: string, ev: Record<string, unknown>): boolean {
  return ELIO_UID_RE.test(uid) && !ev.organizer && !ev.attendee;
}

/**
 * Échappe un texte ics : antislash, point-virgule, virgule et retours à la ligne (CRLF, LF ou CR seul).
 * Les autres caractères de contrôle, interdits par la RFC 5545, sont retirés : un titre ne peut pas ouvrir de ligne.
 */
export function escapeText(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n|\u2028|\u2029/g, "\\n")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");
}

/** Plie une ligne à 75 octets au plus (RFC 5545 §3.1), sans couper un caractère UTF-8. */
export function foldLine(line: string): string {
  const out: string[] = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const size = Buffer.byteLength(ch);
    // La première ligne a 75 octets ; les suivantes commencent par une espace, donc 74 utiles.
    if (bytes + size > (out.length ? 74 : 75)) {
      out.push(current);
      current = "";
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join("\r\n ");
}

/** Instant -> 20261221T090000Z. */
export function icsDate(ms: number): string {
  return new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** Un calendrier ics avec un seul événement, prêt pour un PUT CalDAV. */
export function buildEvent(input: EventInput & { uid: string }, now = Date.now()): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Elio//Agenda//FR",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${input.uid}`,
    `DTSTAMP:${icsDate(now)}`,
    `DTSTART:${icsDate(input.start)}`,
    `DTEND:${icsDate(input.end)}`,
    `SUMMARY:${escapeText(input.title)}`,
    ...(input.description ? [`DESCRIPTION:${escapeText(input.description)}`] : []),
    ...(input.taskId ? [`${TASK_PROP}:${escapeText(input.taskId)}`, "CATEGORIES:Elio"] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(foldLine).join("\r\n") + "\r\n";
}

type VEvent = IcalEvent & Record<string, unknown>;

const DAY = 86_400_000;

/** Occurrences d'un événement entre deux instants : l'événement lui-même, ou sa règle de répétition dépliée. */
function occurrences(ev: VEvent, from: number, to: number): { uid: string; ev: VEvent; start: number; end: number }[] {
  if (String(ev.status ?? "").toUpperCase() === "CANCELLED") return [];
  const start = ev.start ? new Date(ev.start).getTime() : NaN;
  const end = ev.end ? new Date(ev.end).getTime() : start;
  if (Number.isNaN(start) || Number.isNaN(end)) return [];
  const uid = String(ev.uid ?? "");
  const overrides = (ev.recurrences as Record<string, VEvent> | undefined) ?? {};
  if (!ev.rrule) {
    // Répétition dépliée par le serveur (CalDAV « expand ») : node-ical range chaque occurrence dans
    // `recurrences`, deux fois (clé date et clé ISO). Sinon, un simple événement.
    if (!ev.recurrences) return [{ uid, ev, start, end }];
    const instances = new Map<string, VEvent>();
    for (const o of Object.values(overrides)) instances.set(new Date(o.start).toISOString(), o);
    return [...instances].flatMap(([iso, o]) =>
      occurrences({ ...o, recurrences: undefined, rrule: undefined } as VEvent, from, to).map((x) => ({ ...x, uid: `${uid}:${iso}` })),
    );
  }

  // Répétition que le serveur n'a pas dépliée : on la déplie ici, sans les dates exclues et avec les exceptions.
  const duration = end - start;
  const exdates = new Set(Object.keys((ev.exdate as Record<string, unknown> | undefined) ?? {}));
  const out: { uid: string; ev: VEvent; start: number; end: number }[] = [];
  for (const date of ev.rrule.between(new Date(from - duration - DAY), new Date(to), true)) {
    const iso = date.toISOString();
    if (exdates.has(iso) || exdates.has(iso.slice(0, 10))) continue;
    const override = overrides[iso] ?? overrides[iso.slice(0, 10)];
    if (override) {
      out.push(
        ...occurrences({ ...override, rrule: undefined, recurrences: undefined } as VEvent, from, to).map((o) => ({ ...o, uid: `${uid}:${iso}` })),
      );
      continue;
    }
    out.push({ uid: `${uid}:${iso}`, ev, start: date.getTime(), end: date.getTime() + duration });
  }
  return out;
}

/**
 * Ce qui occupe l'agenda d'après un ou plusieurs textes ics (un par événement renvoyé en CalDAV).
 * Les journées entières, les créneaux transparents et les événements annulés ne bloquent pas, comme pour Google.
 * Un événement marqué X-ELIO-TASK est une tâche flexible d'Elio : son id est celui de la tâche.
 * Un événement simple créé par caldav.ts (uid en « @elio », sans organisateur : isElioEvent) est un rendez-vous fixe d'Elio.
 */
export async function parseBusy(texts: string[], from: number, to: number, idPrefix: string): Promise<CalendarBusy[]> {
  const out: CalendarBusy[] = [];
  for (const text of texts) {
    let data: CalendarResponse;
    try {
      data = await ical.async.parseICS(text);
    } catch {
      continue; // un événement illisible ne doit pas masquer les autres
    }
    for (const item of Object.values(data)) {
      if (!item || item.type !== "VEVENT") continue;
      const ev = item as VEvent;
      if (ev.datetype === "date") continue;
      if (String(ev.transparency ?? "").toUpperCase() === "TRANSPARENT") continue;
      const taskId = typeof ev["ELIO-TASK"] === "string" ? (ev["ELIO-TASK"] as string) : null;
      const title = typeof ev.summary === "string" ? ev.summary : String((ev.summary as { val?: string } | undefined)?.val ?? "(sans titre)");
      for (const o of occurrences(ev, from, to)) {
        if (o.end <= from || o.start >= to || o.end <= o.start) continue;
        out.push({
          id: taskId ?? `${idPrefix}:${o.uid}`,
          title: title || "(sans titre)",
          kind: taskId ? "flexible" : "fixed",
          start: o.start,
          end: o.end,
          ...(!taskId && isElioEvent(o.uid, o.ev) ? { elioEventId: o.uid } : {}),
        });
      }
    }
  }
  return out.sort((a, b) => a.start - b.start);
}
