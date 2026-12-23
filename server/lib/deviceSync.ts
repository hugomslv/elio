// Synchronisation avec l'iPhone (ELIO-51). À chaque ouverture, l'app envoie ce qu'elle lit (agenda, rappels) et ce que
// l'utilisateur a changé lui-même dans les événements d'Elio ; elle reçoit ce qui doit figurer sur le téléphone.
// L'app compare et corrige : rejouer une synchronisation interrompue ne crée jamais de doublon.

import { z } from "zod";
import type { DeviceEvent, ElioEventRow } from "./calendars/iphone";
import { db, unwrap, type Person, type TaskRow } from "./db";
import { removeTaskEvent } from "./itemActions";
import { relinkPerson } from "./notes";
import { accountsOf, calendarsOf, type Ctx } from "./orchestrator";
import { deadlineOf, planReminders, type DeviceReminder } from "./reminders-core";
import { recordLateDone } from "./streak";
import { addDays, MIN, msToLocal, todayLocal, userTimeZone } from "./time";

const instant = z.number().int().min(0).max(8.64e15);
const title = z.string().trim().max(500).transform((t) => t.slice(0, 200) || "(sans titre)");
const realDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(d)) && addDays(d, 0) === d);
const slot = { title, start: instant, end: instant };
const forward = (e: { start: number; end: number }) => e.end > e.start;

export const SyncBody = z
  .object({
    /** Fenêtre (ms) dans laquelle l'app compare les événements d'Elio. */
    from: instant,
    to: instant,
    /** Absent : l'agenda de l'iPhone n'est pas relié. */
    calendar: z
      .object({
        events: z.array(z.object({ id: z.string().min(1).max(300), ...slot }).refine(forward)).max(5000),
        edits: z.array(z.object({ id: z.uuid(), ...slot }).refine(forward)).max(500),
        deleted: z.array(z.uuid()).max(500),
      })
      .optional(),
    /** Absent : les rappels ne sont pas reliés. Vide : aucune liste choisie, Elio retire les copies. */
    reminders: z.array(z.object({ id: z.string().min(1).max(300), title, due: realDay.nullable(), done: z.boolean(), recurring: z.boolean().default(false) })).max(3000).optional(),
  })
  .strict();

export type SyncInput = z.infer<typeof SyncBody>;

export type SyncResult = {
  /** Quelque chose a changé dans Elio : l'app recharge la journée. */
  changed: boolean;
  /** Événements d'Elio attendus dans l'app Calendrier sur la fenêtre ; null : ne rien toucher. */
  events: { id: string; title: string; start: number; end: number }[] | null;
  /** Rappels à cocher ou décocher. */
  reminders: { id: string; done: boolean }[];
};

export async function syncDevice(ctx: Ctx, input: SyncInput, now = Date.now()): Promise<SyncResult> {
  // Les changements faits sur le téléphone passent d'abord : la liste renvoyée en tient compte.
  const calendar = input.calendar ? await syncCalendar(ctx, input.calendar) : null;
  const reminders = input.reminders ? await syncReminders(ctx, input.reminders, now) : null;
  return {
    changed: !!calendar?.changed || !!reminders?.changed,
    events: calendar?.linked ? await wantedEvents(ctx, input.from, input.to) : null,
    reminders: reminders?.push ?? [],
  };
}

async function wantedEvents(ctx: Ctx, from: number, to: number) {
  const rows = unwrap<ElioEventRow[]>(
    await db()
      .from("elio_events")
      .select("*")
      .eq("owner", ctx.userId)
      .gte("starts_at", new Date(from).toISOString())
      .lt("starts_at", new Date(to).toISOString())
      .order("starts_at"),
  );
  return rows.map((r) => ({ id: r.id, title: r.title, start: Date.parse(r.starts_at), end: Date.parse(r.ends_at) }));
}

async function syncCalendar(ctx: Ctx, input: NonNullable<SyncInput["calendar"]>): Promise<{ linked: boolean; changed: boolean }> {
  if (!(await accountsOf(ctx)).some((a) => a.provider === "iphone")) return { linked: false, changed: false };

  for (const e of input.edits) await applyEdit(ctx, e);
  for (const id of input.deleted) await applyDeletion(ctx, id);

  const before = unwrap<{ events: DeviceEvent[] } | null>(await db().from("device_calendars").select("events").eq("owner", ctx.userId).maybeSingle());
  const moved = photoKey(before?.events ?? []) !== photoKey(input.events);
  unwrap(
    await db()
      .from("device_calendars")
      .upsert({ owner: ctx.userId, events: input.events, synced_at: new Date().toISOString() }, { onConflict: "owner" })
      .select("owner"),
  );
  return { linked: true, changed: moved || input.edits.length > 0 || input.deleted.length > 0 };
}

/** Contenu de l'agenda, sans dépendre de l'ordre des événements ni de celui des clés (jsonb les réordonne). */
const photoKey = (events: DeviceEvent[]) =>
  events
    .map((e) => JSON.stringify([e.id, e.start, e.end, e.title]))
    .sort()
    .join("\n");

/** L'utilisateur a déplacé ou renommé un événement d'Elio dans l'app Calendrier : Elio suit. */
async function applyEdit(ctx: Ctx, e: { id: string; title: string; start: number; end: number }) {
  const times = { start: new Date(e.start).toISOString(), end: new Date(e.end).toISOString() };
  const [row] = unwrap<ElioEventRow[]>(
    await db().from("elio_events").update({ title: e.title, starts_at: times.start, ends_at: times.end }).eq("owner", ctx.userId).eq("id", e.id).select(),
  );
  if (!row?.task_id) return;
  unwrap(
    await db()
      .from("tasks")
      .update({
        title: e.title,
        duration_min: Math.max(5, Math.round((e.end - e.start) / MIN)),
        scheduled_start: times.start,
        scheduled_end: times.end,
      })
      .eq("owner", ctx.userId)
      .eq("id", row.task_id)
      // La tâche a pu passer dans un autre agenda : ce vieil événement ne la concerne plus.
      .eq("gcal_event_id", row.id)
      .select("id"),
  );
}

/** Événement d'Elio supprimé dans l'app Calendrier. Sa tâche n'est pas perdue : elle retourne dans « À placer ». */
async function applyDeletion(ctx: Ctx, id: string) {
  const [row] = unwrap<ElioEventRow[]>(await db().from("elio_events").delete().eq("owner", ctx.userId).eq("id", id).select());
  if (!row?.task_id) return;
  unwrap(
    await db()
      .from("tasks")
      .update({ scheduled_start: null, scheduled_end: null, gcal_event_id: null, calendar_provider: null })
      .eq("owner", ctx.userId)
      .eq("id", row.task_id)
      .eq("gcal_event_id", row.id)
      .eq("status", "todo")
      .select("id"),
  );
}

/** Durée d'une tâche venue d'un rappel : l'app Rappels n'en donne pas. */
const REMINDER_MIN = 30;

/** Supabase rend 1000 lignes au plus par requête : on lit toutes les pages, sinon des rappels ne suivraient plus. */
async function reminderTasks(ctx: Ctx): Promise<TaskRow[]> {
  const PAGE = 1000;
  const out: TaskRow[] = [];
  for (;;) {
    const page = unwrap<TaskRow[]>(
      await db().from("tasks").select("*").eq("owner", ctx.userId).not("reminder_id", "is", null).order("id").range(out.length, out.length + PAGE - 1),
    );
    out.push(...page);
    if (page.length < PAGE) return out;
  }
}

async function syncReminders(ctx: Ctx, reminders: DeviceReminder[], now: number): Promise<{ changed: boolean; push: SyncResult["reminders"] }> {
  const tz = userTimeZone(ctx.profile.timezone);
  const today = todayLocal(now, tz);
  const tasks = await reminderTasks(ctx);
  const slotDay = (t: TaskRow) => {
    const start = t.scheduled_start ? Date.parse(t.scheduled_start) : 0;
    return start > now ? msToLocal(start, tz).date : null;
  };
  const plan = planReminders(reminders, tasks, today, slotDay);

  for (const { task, patch, unschedule } of plan.update) {
    if (unschedule) await removeTaskEvent(ctx, task);
    const done = patch.status === "done";
    unwrap(
      await db()
        .from("tasks")
        .update({
          ...patch,
          ...(patch.status ? { done_at: done ? new Date(now).toISOString() : null } : {}),
          ...(unschedule ? { scheduled_start: null, scheduled_end: null, gcal_event_id: null, calendar_provider: null } : {}),
        })
        .eq("owner", ctx.userId)
        .eq("id", task.id)
        .select("id"),
    );
    if (done) await recordLateDone(ctx, task.scheduled_start);
    if (!unschedule && patch.title && patch.title !== task.title) await renameEvent(ctx, task, patch.title);
  }
  if (plan.insert.length) {
    unwrap(
      await db()
        .from("tasks")
        .upsert(
          plan.insert.map((r) => ({
            owner: ctx.userId,
            title: r.title,
            duration_min: REMINDER_MIN,
            deadline: deadlineOf(r.due, today),
            reminder_id: r.id,
            reminder_state: { title: r.title, due: r.due, done: r.done },
          })),
          // Deux synchronisations en même temps : la première copie gagne.
          { onConflict: "owner,reminder_id", ignoreDuplicates: true },
        )
        .select("id"),
    );
  }
  return { changed: plan.insert.length > 0 || plan.update.length > 0, push: plan.push };
}

/** Rappel renommé : l'événement de sa tâche suit. Un agenda en panne n'arrête pas la synchronisation. */
async function renameEvent(ctx: Ctx, task: TaskRow, title: string) {
  if (!task.gcal_event_id || !task.scheduled_start || !task.scheduled_end) return;
  const cal = (await calendarsOf(ctx)).all.find((c) => c.id === (task.calendar_provider ?? "google"));
  const input = { title, start: Date.parse(task.scheduled_start), end: Date.parse(task.scheduled_end), taskId: task.id };
  await cal?.updateEvent(task.gcal_event_id, input).catch((err: Error) => console.error("reminder rename", cal.id, err.message));
}

export const BirthdaysBody = z
  .object({
    people: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(120),
          /** « AAAA-MM-JJ », ou « MM-JJ » quand l'année est inconnue ; null : contact sans anniversaire. */
          birthday: z.string().refine((b) => realDay.safeParse(b.length === 5 ? `2000-${b}` : b).success).nullable(),
        }),
      )
      .max(2000),
  })
  .strict();

/**
 * Contacts choisis sur l'iPhone (nom et anniversaire, rien d'autre) : crée les fiches manquantes et complète celles qui n'ont pas de date.
 * Une date déjà connue d'Elio n'est jamais remplacée.
 */
export async function importBirthdays(ctx: Ctx, people: { name: string; birthday: string | null }[]): Promise<{ added: number; completed: number }> {
  const known = unwrap<Person[]>(await db().from("people").select("*").eq("owner", ctx.userId));
  const byName = new Map(known.map((p) => [p.name.toLowerCase(), p]));
  const fresh = new Map<string, { owner: string; name: string; birthday: string | null }>();
  let completed = 0;
  for (const p of people) {
    const key = p.name.toLowerCase();
    const person = byName.get(key);
    if (!person) {
      if (!fresh.has(key)) fresh.set(key, { owner: ctx.userId, ...p });
    } else if (!person.birthday && p.birthday) {
      person.birthday = p.birthday;
      unwrap(await db().from("people").update({ birthday: p.birthday, updated_at: new Date().toISOString() }).eq("owner", ctx.userId).eq("id", person.id).select("id"));
      completed++;
    }
  }
  if (!fresh.size) return { added: 0, completed };
  const added = unwrap<Person[]>(await db().from("people").upsert([...fresh.values()], { onConflict: "owner,name", ignoreDuplicates: true }).select());
  // Les notes qui citaient déjà ces personnes sont reliées à leur nouvelle fiche, par petits groupes.
  for (let i = 0; i < added.length; i += 10) {
    await Promise.all(added.slice(i, i + 10).map((p) => relinkPerson(ctx, p).catch((err: Error) => console.error("relink", err.message))));
  }
  return { added: added.length, completed };
}
