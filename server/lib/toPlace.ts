// Liste « À placer » (ELIO-41) : les tâches à faire qu'Elio n'a pas encore pu mettre dans l'agenda
// (aucun créneau libre, ou aucun agenda relié). Elles restent visibles sur l'écran Aujourd'hui.
// Une tâche « à placer » n'a ni créneau ni événement dans un agenda : la supprimer ne laisse rien derrière.

import { db, unwrap, type TaskRow } from "./db";
import { HttpError } from "./api";
import { calendarsOf, loadBusy, noCalendarReason, schedule, toFlex, type Ctx } from "./orchestrator";
import { findSlot } from "./planner";
import { humanSlot, todayLocal, userTimeZone } from "./time";

export type ToPlaceItem = { id: string; title: string; durationMin: number; deadline: string | null };

/** Tâches à faire sans créneau, les plus urgentes d'abord (échéance la plus proche, puis sans échéance). */
export function unplaced(tasks: TaskRow[]): ToPlaceItem[] {
  return tasks
    .filter((t) => t.status === "todo" && !t.scheduled_start && !t.gcal_event_id)
    .map((t) => ({ id: t.id, title: t.title, durationMin: t.duration_min, deadline: t.deadline }))
    .sort((a, b) => (a.deadline ?? "9999-12-31").localeCompare(b.deadline ?? "9999-12-31"));
}

/** Phrase du brief du matin, ou null s'il ne reste rien à placer. */
export function toPlaceLine(count: number): string | null {
  if (!count) return null;
  return count === 1 ? "1 tâche à placer : ouvre l'app pour lui trouver un créneau." : `${count} tâches à placer : ouvre l'app pour leur trouver un créneau.`;
}

/** La tâche, si elle appartient à l'utilisateur et attend encore un créneau. */
async function unplacedTask(ctx: Ctx, id: string): Promise<TaskRow | null> {
  const rows = unwrap<TaskRow[]>(
    await db().from("tasks").select("*").eq("owner", ctx.userId).eq("id", id).eq("status", "todo").is("scheduled_start", null).is("gcal_event_id", null),
  );
  return rows[0] ?? null;
}

export type PlaceResult = { placed: boolean; message: string };

/** « Trouve-moi un créneau » : relance le planificateur pour une seule tâche. Null si la tâche n'est plus à placer. */
export async function placeTask(ctx: Ctx, id: string, now = Date.now()): Promise<PlaceResult | null> {
  const task = await unplacedTask(ctx, id);
  if (!task) return null;
  if (!(await calendarsOf(ctx)).primary) throw new HttpError(409, noCalendarReason(ctx));
  const tz = userTimeZone(ctx.profile.timezone);
  const busy = await loadBusy(ctx, now);
  const slot = findSlot(toFlex(task), busy, ctx.settings, now, todayLocal(now, tz));
  if (!slot) {
    const before = task.deadline ? " avant sa date limite" : "";
    return { placed: false, message: `Toujours pas de créneau libre pour « ${task.title} »${before}. Elle reste dans À placer.` };
  }
  await schedule(ctx, task, slot, { busy, tasks: [task] });
  return { placed: true, message: `« ${task.title} » : ${humanSlot(slot.start, tz)}.` };
}

/**
 * Supprime une tâche à placer (elle n'a pas d'événement dans l'agenda). Faux si elle n'existe pas ou n'est plus à placer.
 * La copie d'un rappel de l'iPhone est seulement abandonnée : supprimée, elle reviendrait à la synchronisation suivante.
 */
export async function deleteUnplaced(ctx: Ctx, id: string): Promise<boolean> {
  const task = await unplacedTask(ctx, id);
  if (!task) return false;
  if (task.reminder_id) {
    const dropped = unwrap<TaskRow[]>(await db().from("tasks").update({ status: "dropped" }).eq("owner", ctx.userId).eq("id", id).eq("status", "todo").select());
    return dropped.length > 0;
  }
  const removed = unwrap<TaskRow[]>(
    await db().from("tasks").delete().eq("owner", ctx.userId).eq("id", id).eq("status", "todo").is("scheduled_start", null).is("gcal_event_id", null).select(),
  );
  return removed.length > 0;
}
