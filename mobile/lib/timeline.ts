// Chronologie de la journée : rendez-vous et tâches mêlés, triés par heure.

import type { PlanEvent, PlanTask, TodayPlan } from "./types";

export type TimelineItem =
  | ({ type: "event"; key: string } & PlanEvent)
  | ({ type: "task"; key: string } & PlanTask);

/**
 * Trie par heure de début. À heure égale, le rendez-vous passe avant la tâche
 * (il est fixe), puis l'ordre d'origine est conservé.
 */
export function buildTimeline(plan: Pick<TodayPlan, "events" | "tasks">): TimelineItem[] {
  const items: TimelineItem[] = [
    ...plan.events.map((e, i) => ({ ...e, type: "event" as const, key: `e${i}-${e.time}-${e.title}` })),
    ...plan.tasks.map((t) => ({ ...t, type: "task" as const, key: `t${t.id}` })),
  ];
  const rank = (i: TimelineItem) => (i.type === "event" ? 0 : 1);
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => a.item.time.localeCompare(b.item.time) || rank(a.item) - rank(b.item) || a.index - b.index)
    .map(({ item }) => item);
}

/** Avancement des tâches : faites / total, et fraction entre 0 et 1. */
export function progress(tasks: PlanTask[]): { done: number; total: number; ratio: number } {
  const done = tasks.filter((t) => t.done).length;
  return { done, total: tasks.length, ratio: tasks.length ? done / tasks.length : 0 };
}

/** Coche ou décoche une tâche dans le plan (copie), pour la mise à jour optimiste. */
export function withTaskDone(plan: TodayPlan, id: string, done: boolean): TodayPlan {
  return { ...plan, tasks: plan.tasks.map((t) => (t.id === id ? { ...t, done } : t)) };
}
