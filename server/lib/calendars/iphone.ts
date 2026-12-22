// L'agenda de l'iPhone (ELIO-51). Le serveur ne peut pas ouvrir le téléphone : l'app lui envoie une photo de l'agenda
// (device_calendars) et recopie dans l'app Calendrier ce qu'Elio a créé (elio_events), voir lib/deviceSync.ts.
// Sans rien de relié, elio_events sert d'agenda interne (calendarsOf). Pour le reste d'Elio, c'est un agenda comme les autres : tout se lit et s'écrit en base, sans réseau.

import { db, unwrap } from "../db";
import type { CalendarBusy, CalendarProvider } from "./types";

/** Événement du téléphone, tel que l'app l'envoie. Instants en ms. */
export type DeviceEvent = { id: string; title: string; start: number; end: number };

export type ElioEventRow = { id: string; task_id: string | null; title: string; starts_at: string; ends_at: string };

/** Préfixe des événements venus du téléphone, pour reconnaître les copies d'autres agendas. */
const DEVICE_PREFIX = "iphone:";

const iso = (ms: number) => new Date(ms).toISOString();
const slotKey = (b: { title: string; start: number; end: number }) => `${b.start}|${b.end}|${b.title.trim().toLowerCase()}`;

/**
 * Retire de `busy` les événements du téléphone déjà connus par une autre source : l'app Calendrier montre aussi les
 * comptes Google, iCloud ou Outlook reliés à Elio et l'abonnement HyperPlanning. Titre et horaires doivent être
 * identiques : un autre « Sport » dans la semaine est un vrai rendez-vous.
 */
export function withoutCopies(busy: CalendarBusy[], others: CalendarBusy[]): CalendarBusy[] {
  if (!others.length) return busy;
  const slots = new Set(others.map(slotKey));
  return busy.filter((b) => !b.id.startsWith(DEVICE_PREFIX) || !slots.has(slotKey(b)));
}

/**
 * Parmi ces événements de tâches, ceux que leur tâche désigne encore (les autres sont des restes d'un déplacement vers
 * un autre agenda). Par lots : Supabase rend 1000 lignes au plus, et l'adresse de la requête a une longueur limitée.
 */
async function heldEvents(owner: string, rows: ElioEventRow[]): Promise<Set<string | null>> {
  const BATCH = 100;
  const ids = rows.filter((r) => r.task_id).map((r) => r.id);
  const held = new Set<string | null>();
  for (let i = 0; i < ids.length; i += BATCH) {
    const found = unwrap<{ gcal_event_id: string | null }[]>(
      await db()
        .from("tasks")
        .select("gcal_event_id")
        .eq("owner", owner)
        .eq("calendar_provider", "iphone")
        .neq("status", "dropped")
        .in("gcal_event_id", ids.slice(i, i + BATCH)),
    );
    for (const t of found) held.add(t.gcal_event_id);
  }
  return held;
}

/**
 * Avant de relier à nouveau l'iPhone : oublie les événements de tâches déplacées dans un autre agenda ou abandonnées
 * entre-temps. Sinon ils reviendraient en double sur le téléphone.
 */
export async function pruneEvents(owner: string): Promise<void> {
  const PAGE = 1000;
  const rows: ElioEventRow[] = [];
  for (;;) {
    const page = unwrap<ElioEventRow[]>(
      await db().from("elio_events").select("*").eq("owner", owner).not("task_id", "is", null).order("id").range(rows.length, rows.length + PAGE - 1),
    );
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  const keep = await heldEvents(owner, rows);
  for (const r of rows) if (!keep.has(r.id)) unwrap(await db().from("elio_events").delete().eq("owner", owner).eq("id", r.id).select("id"));
}

export function iphoneProvider(owner: string): CalendarProvider {
  return {
    id: "iphone",

    async listBusy(from, to) {
      const [photo, own] = await Promise.all([
        db().from("device_calendars").select("events").eq("owner", owner).maybeSingle().then(unwrap<{ events: DeviceEvent[] } | null>),
        db()
          .from("elio_events")
          .select("*")
          .eq("owner", owner)
          .lt("starts_at", iso(to))
          .gt("ends_at", iso(from))
          .then(unwrap<ElioEventRow[]>),
      ]);
      const held = await heldEvents(owner, own);
      return [
        ...(photo?.events ?? [])
          .filter((e) => e.start < to && e.end > from)
          .map((e): CalendarBusy => ({ id: `${DEVICE_PREFIX}${e.id}:${e.start}`, title: e.title, kind: "fixed", start: e.start, end: e.end })),
        ...own.filter((r) => !r.task_id || held.has(r.id)).map((r): CalendarBusy => {
          const slot = { title: r.title, start: Date.parse(r.starts_at), end: Date.parse(r.ends_at) };
          return r.task_id ? { id: r.task_id, kind: "flexible", ...slot } : { id: r.id, kind: "fixed", elioEventId: r.id, ...slot };
        }),
      ];
    },

    async createEvent({ title, start, end, taskId }) {
      const row = unwrap<{ id: string }>(
        await db().from("elio_events").insert({ owner, task_id: taskId ?? null, title, starts_at: iso(start), ends_at: iso(end) }).select("id").single(),
      );
      return row.id;
    },

    async updateEvent(eventId, { title, start, end }) {
      const rows = unwrap<{ id: string }[]>(
        await db().from("elio_events").update({ title, starts_at: iso(start), ends_at: iso(end) }).eq("owner", owner).eq("id", eventId).select("id"),
      );
      if (!rows.length) throw new Error("ce rendez-vous n'est plus dans l'agenda de ton iPhone");
    },

    async deleteEvent(eventId) {
      unwrap(await db().from("elio_events").delete().eq("owner", owner).eq("id", eventId).select("id"));
    },
  };
}
