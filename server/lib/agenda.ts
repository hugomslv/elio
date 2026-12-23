// Agenda de l'app (ELIO-20) : plusieurs jours d'affilée, rendez-vous, cours et tâches, en lecture seule.
// Même forme que la journée de GET /api/tasks (todayPlan), un objet par jour.

import { db, unwrap, type TaskRow } from "./db";
import { listAllBusy, withoutCopies } from "./calendars";
import { calendarsOf } from "./orchestrator";
import { feedsDownLabels, readFeeds } from "./icalFeeds";
import { HttpError } from "./api";
import type { Ctx } from "./orchestrator";
import type { CalendarBusy } from "./calendars/types";
import type { Busy } from "./planner";
import { plansBetween } from "./plans";
import type { PlanRow } from "./plans-core";
import { taskMarks, type TaskMarks } from "./taskOrigin";
import { addDays, localToMs, msToLocal, userTimeZone } from "./time";

export const MAX_AGENDA_DAYS = 14;

export type AgendaDay = {
  date: string;
  /** `source` : nom du lien iCal d'où vient l'événement (ELIO-52), absent pour les agendas reliés. */
  events: { title: string; time: string; end: string; kind: Busy["kind"]; source?: string }[];
  tasks: ({ id: string; title: string; time: string; durationMin: number; done: boolean } & TaskMarks)[];
  /** Projets (vacances, week-end) qui couvrent ce jour (ELIO-58) ; absent s'il n'y en a pas. */
  plans?: { id: string; title: string; confirmed: boolean; people: string[]; noteId: string | null }[];
};

/** Lit `?start=AAAA-MM-JJ&days=N` (7 jours par défaut, 14 au plus). */
export function parseAgendaQuery(url: string, today: string): { start: string; days: number } {
  const params = new URL(url).searchParams;
  const start = params.get("start") ?? today;
  // addDays(start, 0) === start écarte aussi les dates impossibles (2026-02-31), que Date.parse accepte.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || Number.isNaN(Date.parse(start)) || addDays(start, 0) !== start) throw new HttpError(400, "Date de début invalide.");
  const raw = params.get("days");
  const days = raw === null ? 7 : Number(raw);
  if (!Number.isInteger(days) || days < 1 || days > MAX_AGENDA_DAYS) throw new HttpError(400, `Entre 1 et ${MAX_AGENDA_DAYS} jours.`);
  return { start, days };
}

/**
 * Range rendez-vous et tâches jour par jour, en heure locale. Un rendez-vous sur plusieurs jours apparaît
 * chaque jour, coupé à minuit (fin « 24:00 »). Les copies Google des tâches d'Elio sont ignorées :
 * la tâche elle-même est déjà là.
 */
export function agendaDays(start: string, days: number, tz: string, busy: CalendarBusy[], tasks: TaskRow[], plans: PlanRow[] = []): AgendaDay[] {
  const taskIds = new Set(tasks.map((t) => t.id));
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(start, i);
    const from = localToMs(date, "00:00", tz);
    const to = localToMs(addDays(date, 1), "00:00", tz);
    const events = busy
      .filter((b) => b.start < to && b.end > from && !taskIds.has(b.id))
      .sort((a, b) => a.start - b.start)
      .map((b) => ({
        title: b.title,
        time: msToLocal(Math.max(b.start, from), tz).time,
        end: b.end >= to ? "24:00" : msToLocal(b.end, tz).time,
        kind: b.kind,
        ...(b.source ? { source: b.source } : {}),
      }));
    const dayTasks = tasks
      .filter((t) => t.scheduled_start && Date.parse(t.scheduled_start) >= from && Date.parse(t.scheduled_start) < to)
      .map((t) => ({
        id: t.id,
        title: t.title,
        time: msToLocal(Date.parse(t.scheduled_start!), tz).time,
        durationMin: t.duration_min,
        done: t.status === "done",
        ...taskMarks(t, tz),
      }))
      .sort((a, b) => a.time.localeCompare(b.time));
    const dayPlans = plans
      .filter((p) => p.starts_on && p.ends_on && p.starts_on <= date && date <= p.ends_on)
      .map((p) => ({ id: p.id, title: p.title, confirmed: p.status === "confirmed", people: p.people, noteId: p.note_id }));
    return { date, events, tasks: dayTasks, ...(dayPlans.length ? { plans: dayPlans } : {}) };
  });
}

/** Un agenda relié qui ne répond pas n'empêche pas d'afficher le reste (les liens iCal, eux, sont gérés par readFeeds). */
async function orEmpty(source: string, p: Promise<Busy[]>): Promise<Busy[]> {
  try {
    return await p;
  } catch (err) {
    console.error(`agenda: ${source} indisponible`, (err as Error).message);
    return [];
  }
}

export async function agenda(
  ctx: Ctx,
  start: string,
  days: number,
): Promise<{ googleConnected: boolean; unavailableFeeds: string[]; days: AgendaDay[] }> {
  const tz = userTimeZone(ctx.profile.timezone);
  const from = localToMs(start, "00:00", tz);
  const to = localToMs(addDays(start, days), "00:00", tz);
  const [cal, feeds, tasks, plans] = await Promise.all([
    orEmpty("Agendas", calendarsOf(ctx).then((cals) => listAllBusy(cals, from, to))),
    readFeeds(ctx, from, to),
    db()
      .from("tasks")
      .select("*")
      .eq("owner", ctx.userId)
      .in("status", ["todo", "done"])
      .gte("scheduled_start", new Date(from).toISOString())
      .lt("scheduled_start", new Date(to).toISOString())
      .then(unwrap<TaskRow[]>),
    plansBetween(ctx, start, addDays(start, days - 1)),
  ]);
  return {
    googleConnected: !!ctx.google,
    unavailableFeeds: feedsDownLabels(ctx),
    days: agendaDays(start, days, tz, [...withoutCopies(cal, feeds), ...feeds], tasks, plans),
  };
}
