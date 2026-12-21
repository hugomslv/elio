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

/** Heure de fin "HH:MM" d'un élément (la tâche finit après sa durée). */
export function endTime(item: TimelineItem): string {
  if (item.type === "event") return item.end;
  const [h, m] = item.time.split(":").map(Number);
  const total = Math.min(h * 60 + m + item.durationMin, 24 * 60 - 1);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** Un élément est passé quand il est fini à l'heure `now` ("HH:MM"). */
export function isPast(item: TimelineItem, now: string): boolean {
  // Un rendez-vous qui finit « avant » son début déborde sur le lendemain : il n'est pas passé.
  const end = endTime(item);
  if (end < item.time) return false;
  return end <= now;
}

/**
 * Position du repère « Maintenant » : l'indice du premier élément qui commence après `now`.
 * Renvoie null si la journée n'est pas aujourd'hui ou s'il n'y a rien à repérer.
 */
export function nowIndex(items: TimelineItem[], now: string, isToday: boolean): number | null {
  if (!isToday || !items.length) return null;
  const i = items.findIndex((item) => item.time > now);
  return i === -1 ? items.length : i;
}

/** Minutes entre deux heures "HH:MM" (passe minuit si la fin est plus tôt que le début). */
export function minutesBetween(start: string, end: string): number {
  const toMin = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };
  const diff = toMin(end) - toMin(start);
  return diff >= 0 ? diff : diff + 24 * 60;
}
