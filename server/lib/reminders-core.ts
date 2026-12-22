// Rappels de l'iPhone et tâches d'Elio (ELIO-51) : qui a changé depuis la dernière fois ? Logique pure.
// `reminder_state` garde le rappel tel que vu à la dernière synchronisation. S'il a changé sur le téléphone depuis,
// le téléphone a raison ; sinon c'est la case cochée dans Elio qui est recopiée sur le téléphone.

import type { ReminderState, TaskRow } from "./db";

export type DeviceReminder = ReminderState & { id: string };

export type ReminderPlan = {
  /** Rappels ouverts qu'Elio ne connaît pas encore. */
  insert: DeviceReminder[];
  update: {
    task: TaskRow;
    patch: Partial<Pick<TaskRow, "title" | "deadline" | "status" | "reminder_id" | "reminder_state">>;
    /** Le créneau prévu ne vaut plus : la tâche retourne dans « À placer ». */
    unschedule: boolean;
  }[];
  /** Rappels à cocher ou décocher sur le téléphone. */
  push: { id: string; done: boolean }[];
};

const same = (a: ReminderState | null | undefined, b: ReminderState) => !!a && a.title === b.title && a.due === b.due && a.done === b.done;

/** Une échéance déjà passée ne limite plus rien : sinon le planificateur ne trouverait jamais de créneau. */
export const deadlineOf = (due: string | null, today: string) => (due && due >= today ? due : null);

/** `slotDay` : jour local du créneau de la tâche s'il est encore à venir, sinon null. */
export function planReminders(reminders: DeviceReminder[], tasks: TaskRow[], today: string, slotDay: (t: TaskRow) => string | null): ReminderPlan {
  const plan: ReminderPlan = { insert: [], update: [], push: [] };
  const byId = new Map(tasks.flatMap((t) => (t.reminder_id ? [[t.reminder_id, t] as const] : [])));
  const seen = new Set<string>();

  for (const r of reminders) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    const task = byId.get(r.id);
    if (!task) {
      if (!r.done) plan.insert.push(r);
      continue;
    }
    const state: ReminderState = { title: r.title, due: r.due, done: r.done };
    const before = task.reminder_state;
    if (same(before, state)) {
      if (task.status === "done" && !r.done) plan.push.push({ id: r.id, done: true });
      if (task.status === "todo" && r.done) plan.push.push({ id: r.id, done: false });
      continue;
    }
    if (r.done) {
      plan.update.push({ task, patch: { reminder_state: state, ...(task.status === "todo" ? { status: "done" } : {}) }, unschedule: false });
      continue;
    }
    if (task.status === "done" && before && before.due !== r.due) {
      // Rappel qui se répète : la tâche faite reste dans l'historique, la prochaine fois est une nouvelle tâche.
      plan.update.push({ task, patch: { reminder_id: null, reminder_state: null }, unschedule: false });
      plan.insert.push(r);
      continue;
    }
    const day = slotDay(task);
    const dueMoved = !before || before.due !== r.due;
    plan.update.push({
      task,
      patch: { title: r.title, status: "todo", deadline: dueMoved ? deadlineOf(r.due, today) : task.deadline, reminder_state: state },
      unschedule: !!task.scheduled_start && (task.status !== "todo" || (dueMoved && (!day || (!!r.due && day > r.due)))),
    });
  }

  // Rappel supprimé sur le téléphone, ou liste décochée : la tâche encore à faire disparaît d'Elio.
  for (const [id, task] of byId) {
    if (seen.has(id) || !task.reminder_state) continue;
    const open = task.status === "todo";
    plan.update.push({ task, patch: { reminder_state: null, ...(open ? { status: "dropped" } : {}) }, unschedule: open && !!task.scheduled_start });
  }
  return plan;
}
