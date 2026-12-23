// Déplacer, modifier, annuler une tâche ou un rendez-vous (ELIO-39). La cible est une réf. du contexte (T1, E2…) :
// si Claude hésite entre plusieurs, Elio demande au lieu d'agir. Les événements que l'utilisateur a mis lui-même
// dans son agenda ne sont jamais modifiés ni supprimés : seuls ceux créés par Elio le sont.

import type { CalendarBusy } from "./calendars/types";
import { targetLabel, type Target, type Targets } from "./conversation";
import { db, unwrap, type TaskRow } from "./db";
import type { Action } from "./interpret";
import { deletePlanned } from "./plannedMessages";
import { calendarsOf, clashLine, createEvent, makeRoom, placeTask, schedule, toFlex, type Ctx, type State } from "./orchestrator";
import { findSlot, overlaps, type Interval } from "./planner";
import { humanSlot, localToMs, MIN, msToLocal, todayLocal } from "./time";

type MoveAction = Extract<Action, { type: "move" }>;
type EditAction = Extract<Action, { type: "edit" }>;
type CancelAction = Extract<Action, { type: "cancel" }>;

/** L'action n'a pas été faite, pour une raison à dire telle quelle à l'utilisateur (question, refus). */
export class Refusal extends Error {}

/** La cible désignée, seule ; sinon Elio demande de laquelle il s'agit (jamais d'action au hasard). */
export function pickTarget(targets: Targets | undefined, refs: string[]): Target {
  const found = [...new Set(refs.map((r) => r.trim().toUpperCase()))].flatMap((r) => targets?.get(r) ?? []);
  if (!found.length) throw new Refusal("Je ne retrouve pas de quoi tu parles. Tu peux me redonner son nom ?");
  if (found.length > 1) throw new Refusal(`Tu parles de quoi exactement : ${found.map(targetLabel).join(" ou ")} ?`);
  return found[0];
}

/** Un événement que l'utilisateur a mis lui-même : Elio n'y touche pas et le dit. */
function ownEvent(event: CalendarBusy, refusal: string): asserts event is CalendarBusy & { elioEventId: string } {
  if (!event.elioEventId) {
    throw new Refusal(`« ${event.title} » n'a pas été créé par moi : ${refusal}. Tu peux le changer directement dans ton agenda.`);
  }
}

/** Un message à envoyer se refait en entier (plan_message), il ne se déplace pas comme un rendez-vous. */
const redoMessage = (name: string) => new Refusal(`Pour changer le message à ${name}, redis-moi le jour, l'heure et ce que tu veux lui dire.`);

async function calendarOf(ctx: Ctx, event: CalendarBusy) {
  const cal = (await calendarsOf(ctx)).all.find((p) => p.id === event.provider);
  if (!cal) throw new Error("l'agenda qui porte ce rendez-vous n'est plus relié");
  return cal;
}

const frDay = (date: string) => date.split("-").reverse().slice(0, 2).join(".");

export async function moveItem(ctx: Ctx, a: MoveAction, state: State, now: number): Promise<string> {
  const target = pickTarget(state.targets, a.targets);
  if (target.kind === "message") throw redoMessage(target.message.to_name);
  const today = todayLocal(now);
  if (target.kind === "event") {
    const ev = target.event;
    ownEvent(ev, "je ne le déplace pas");
    if (!a.date && !a.start) throw new Refusal(`Quand veux-tu mettre « ${ev.title} » ?`);
    const current = msToLocal(ev.start);
    const start = localToMs(a.date ?? current.date, a.start ?? current.time);
    const to = { start, end: start + (ev.end - ev.start) };
    await (await calendarOf(ctx, ev)).updateEvent(ev.elioEventId, { title: ev.title, ...to });
    Object.assign(ev, to);
    return lines(`J'ai déplacé « ${ev.title} » ${humanSlot(start)}.`, clashLine(to, state.busy, ev.id), await makeRoom(ctx, to, state, now));
  }

  const task = target.task;
  const others = state.busy.filter((b) => b.id !== task.id);
  let to: Interval | null;
  if (a.start) {
    const day = a.date ?? (task.scheduled_start ? msToLocal(Date.parse(task.scheduled_start)).date : today);
    const start = localToMs(day, a.start);
    to = { start, end: start + task.duration_min * MIN };
  } else if (a.date) {
    to = findSlot({ ...toFlex(task), earliest: a.date, deadline: a.date }, others, ctx.settings, now, today);
    if (!to) throw new Refusal(`Je n'ai pas de place le ${frDay(a.date)} pour « ${task.title} ». Tu veux me donner une heure ?`);
  } else {
    // « Replanifie » : le planificateur choisit, en gardant l'ancien créneau occupé pour en trouver un autre.
    to = findSlot(toFlex(task), state.busy, ctx.settings, now, today);
    if (!to) throw new Refusal(`Je n'ai pas trouvé d'autre créneau pour « ${task.title} »${task.deadline ? " avant sa date limite" : ""}.`);
  }
  await placeTask(ctx, task, to, state);
  return lines(`J'ai déplacé « ${task.title} » ${humanSlot(to.start)}.`, clashLine(to, state.busy, task.id), await makeRoom(ctx, to, state, now, task.id));
}

export async function editItem(ctx: Ctx, a: EditAction, state: State, now: number): Promise<string> {
  const target = pickTarget(state.targets, a.targets);
  if (target.kind === "message") throw redoMessage(target.message.to_name);
  const title = a.title?.trim() || null;
  const durationMin = a.durationMin && a.durationMin > 0 ? a.durationMin : null;
  return target.kind === "event"
    ? editEvent(ctx, target.event, { title, durationMin, deadline: a.deadline, fixed: a.fixed }, state, now)
    : editTask(ctx, target.task, { title, durationMin, deadline: a.deadline, fixed: a.fixed }, state, now);
}

type Changes = { title: string | null; durationMin: number | null; deadline: string | null; fixed: boolean | null };

function describeChanges(c: Changes): string {
  return [
    c.title ? `nouveau titre « ${c.title} »` : "",
    c.durationMin ? `${c.durationMin} min` : "",
    c.deadline ? `à faire avant le ${frDay(c.deadline)}` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

async function editEvent(ctx: Ctx, ev: CalendarBusy, c: Changes, state: State, now: number): Promise<string> {
  ownEvent(ev, "je ne le modifie pas");
  const cal = await calendarOf(ctx, ev);
  const title = c.title ?? ev.title;
  const durationMin = c.durationMin ?? Math.round((ev.end - ev.start) / MIN);

  if (c.fixed === false) {
    // Le rendez-vous devient une tâche flexible : le planificateur lui trouve un créneau.
    const row = unwrap<TaskRow>(
      await db()
        .from("tasks")
        .insert({ owner: ctx.userId, title, duration_min: durationMin, deadline: c.deadline, priority: 1, school_ok: false })
        .select()
        .single(),
    );
    await cal.deleteEvent(ev.elioEventId);
    state.busy = state.busy.filter((b) => b !== ev);
    state.tasks.push(row);
    const slot = findSlot(toFlex(row), state.busy, ctx.settings, now, todayLocal(now));
    if (!slot) return `« ${title} » est maintenant une tâche flexible, mais je n'ai pas encore trouvé de créneau.`;
    await schedule(ctx, row, slot, state);
    return `« ${title} » est maintenant une tâche flexible : ${humanSlot(slot.start)}.`;
  }

  if (!c.title && !c.durationMin) {
    throw new Refusal(c.deadline ? `« ${ev.title} » est un rendez-vous fixe : il n'a pas de date limite.` : `Qu'est-ce que je change à « ${ev.title} » ?`);
  }
  const to = { start: ev.start, end: ev.start + durationMin * MIN };
  await cal.updateEvent(ev.elioEventId, { title, ...to });
  Object.assign(ev, { title, ...to });
  return lines(
    `C'est modifié : « ${title} » (${describeChanges({ ...c, deadline: null })}).`,
    clashLine(to, state.busy, ev.id),
    await makeRoom(ctx, to, state, now),
  );
}

async function editTask(ctx: Ctx, task: TaskRow, c: Changes, state: State, now: number): Promise<string> {
  if (c.fixed === true) return fixTask(ctx, task, c, state);
  if (!c.title && !c.durationMin && !c.deadline) throw new Refusal(`Qu'est-ce que je change à « ${task.title} » ?`);

  const patch = {
    ...(c.title ? { title: c.title } : {}),
    ...(c.durationMin ? { duration_min: c.durationMin } : {}),
    ...(c.deadline ? { deadline: c.deadline } : {}),
  };
  unwrap(await db().from("tasks").update(patch).eq("id", task.id).eq("owner", ctx.userId).select("id"));
  Object.assign(task, patch);
  const done = `C'est modifié : « ${task.title} » (${describeChanges(c)}).`;
  if (!task.scheduled_start) return done;

  // Déjà placée : on garde son créneau s'il convient encore, sinon le planificateur en cherche un autre.
  const start = Date.parse(task.scheduled_start);
  const same = { start, end: start + task.duration_min * MIN };
  const others = state.busy.filter((b) => b.id !== task.id);
  const fits = !others.some((b) => overlaps(b, same)) && (!task.deadline || msToLocal(start).date <= task.deadline);
  const to = fits ? same : findSlot(toFlex(task), others, ctx.settings, now, todayLocal(now));
  if (!to) return `${done} Mais je n'ai plus de créneau qui convient : elle reste ${humanSlot(start)} pour l'instant. Qu'est-ce qu'on fait ?`;
  await placeTask(ctx, task, to, state);
  return fits ? done : `${done} Je l'ai déplacée ${humanSlot(to.start)}.`;
}

/** La tâche devient un rendez-vous fixe à son créneau actuel. */
async function fixTask(ctx: Ctx, task: TaskRow, c: Changes, state: State): Promise<string> {
  if (!task.scheduled_start) throw new Refusal(`« ${task.title} » n'a pas encore de créneau : dis-moi quand la fixer.`);
  const title = c.title ?? task.title;
  const start = Date.parse(task.scheduled_start);
  const end = start + (c.durationMin ?? task.duration_min) * MIN;
  const created = await createEvent(ctx, { title, start, end });
  await removeTaskEvent(ctx, task);
  await dropTask(ctx, task, state);
  state.busy.push({ id: created.id, title, kind: "fixed", start, end, elioEventId: created.id, provider: created.provider });
  return `« ${title} » est maintenant un rendez-vous fixe, ${humanSlot(start)}.`;
}

export async function cancelItem(ctx: Ctx, a: CancelAction, state: State): Promise<string> {
  const target = pickTarget(state.targets, a.targets);
  if (target.kind === "message") {
    await deletePlanned(ctx, target.message.id);
    state.targets?.delete(target.ref);
    return `C'est arrêté : ${targetLabel(target)}.`;
  }
  if (target.kind === "event") {
    const ev = target.event;
    ownEvent(ev, "je ne le supprime pas");
    await (await calendarOf(ctx, ev)).deleteEvent(ev.elioEventId);
    state.busy = state.busy.filter((b) => b !== ev);
    state.targets?.delete(target.ref);
    return `J'ai annulé « ${ev.title} » (${humanSlot(ev.start)}).`;
  }
  await removeTaskEvent(ctx, target.task);
  await dropTask(ctx, target.task, state);
  state.targets?.delete(target.ref);
  return `J'ai supprimé la tâche « ${target.task.title} ».`;
}

/** Retire l'événement d'une tâche de l'agenda qui le porte (s'il est encore relié). */
export async function removeTaskEvent(ctx: Ctx, task: TaskRow) {
  if (!task.gcal_event_id) return;
  const where = task.calendar_provider ?? "google";
  const cal = (await calendarsOf(ctx)).all.find((p) => p.id === where);
  await cal?.deleteEvent(task.gcal_event_id);
}

/** La tâche est abandonnée (statut « dropped ») et sort de l'état courant. */
async function dropTask(ctx: Ctx, task: TaskRow, state: State) {
  unwrap(await db().from("tasks").update({ status: "dropped" }).eq("id", task.id).eq("owner", ctx.userId).select("id"));
  state.tasks = state.tasks.filter((t) => t.id !== task.id);
  state.busy = state.busy.filter((b) => b.id !== task.id);
}

const lines = (...parts: (string | string[] | null)[]) => parts.flat().filter(Boolean).join("\n");
