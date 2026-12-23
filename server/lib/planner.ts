// Le planificateur : du code simple et prévisible, sans IA.
// Il reçoit ce qui est déjà occupé et trouve où placer les tâches flexibles.

import type { Region } from "./dates";
import { addDays, localToMs, MIN } from "./time";

export type Interval = { start: number; end: number };

export type Busy = Interval & {
  id: string;
  title: string;
  /** fixed = jamais déplacé ; flexible = tâche que le planificateur peut bouger ; school = cours (fixe) ; plan = jours d'un projet (ELIO-58). */
  kind: "fixed" | "flexible" | "school" | "plan";
};

export type FlexTask = {
  id: string;
  title: string;
  durationMin: number;
  /** Date limite incluse "YYYY-MM-DD", ou null. */
  deadline: string | null;
  /** Pas avant cette date "YYYY-MM-DD", ou null. */
  earliest: string | null;
  priority: number; // plus grand = plus important
  postponeCount: number;
  /** La tâche peut se faire pendant un cours (si le réglage `schoolTasks` vaut « small » et qu'elle est courte). */
  schoolOk: boolean;
};

export type Settings = {
  dayStart: string; // "07:00"
  dayEnd: string; // "22:00"
  meals: { start: string; end: string }[]; // ex. [{12:00-13:00}, {19:00-19:45}]
  bufferMin: number; // marge autour des rendez-vous fixes (trajets)
  horizonDays: number; // jusqu'où chercher sans date limite
  maxPostpones: number; // après ce nombre de reports, on demande
  morningTime: string; // "07:00" : heure du programme du jour
  eveningTime: string; // "21:00" : heure du bilan du soir
  /** auto = Elio déplace seul et prévient ; ask = Elio propose et attend un « oui ». */
  moveMode: "auto" | "ask";
  /** none = rien pendant les cours ; small = petites tâches (≤ 20 min, marquées schoolOk) autorisées. */
  schoolTasks: "none" | "small";
  /** Jours de repos (1 = lundi … 7 = dimanche) : ils ne cassent jamais la série (ELIO-42). */
  restDays: number[];
  /** Où vit la personne (lib/dates.ts) ; absent tant qu'elle ne l'a pas dit. */
  region?: Region;
};

export const DEFAULT_SETTINGS: Settings = {
  dayStart: "07:00",
  dayEnd: "22:00",
  meals: [
    { start: "12:00", end: "13:00" },
    { start: "19:00", end: "19:45" },
  ],
  bufferMin: 15,
  horizonDays: 14,
  maxPostpones: 3,
  morningTime: "07:00",
  eveningTime: "21:00",
  moveMode: "auto",
  schoolTasks: "none",
  restDays: [7],
};

/** Durée maximale d'une tâche qu'on peut glisser pendant un cours. */
export const SCHOOL_TASK_MAX_MIN = 20;

/** Vrai si la tâche peut être placée pendant un cours, selon les réglages. */
export function fitsDuringSchool(task: FlexTask, s: Settings): boolean {
  return s.schoolTasks === "small" && task.schoolOk && task.durationMin <= SCHOOL_TASK_MAX_MIN;
}

export function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}

/** Fenêtres où l'on a le droit de planifier, jour par jour, repas exclus. */
export function allowedWindows(fromDate: string, days: number, s: Settings): Interval[] {
  const out: Interval[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(fromDate, i);
    let windows: Interval[] = [{ start: localToMs(date, s.dayStart), end: localToMs(date, s.dayEnd) }];
    for (const meal of s.meals) {
      windows = subtract(windows, { start: localToMs(date, meal.start), end: localToMs(date, meal.end) });
    }
    out.push(...windows);
  }
  return out;
}

/** Retire `cut` de chaque intervalle. */
export function subtract(windows: Interval[], cut: Interval): Interval[] {
  const out: Interval[] = [];
  for (const w of windows) {
    if (!overlaps(w, cut)) {
      out.push(w);
      continue;
    }
    if (cut.start > w.start) out.push({ start: w.start, end: cut.start });
    if (cut.end < w.end) out.push({ start: cut.end, end: w.end });
  }
  return out;
}

/** Créneaux libres : fenêtres autorisées moins tout ce qui est occupé (avec marge autour des rendez-vous). */
export function freeSlots(windows: Interval[], busy: Busy[], s: Settings): Interval[] {
  let free = windows;
  for (const b of busy) {
    const pad = b.kind === "flexible" ? 0 : s.bufferMin * MIN;
    free = subtract(free, { start: b.start - pad, end: b.end + pad });
  }
  return free.filter((f) => f.end > f.start);
}

/** Au-delà de ce nombre de jours après aujourd'hui, Elio ne planifie pas (ni ne lit les agendas). */
export const MAX_HORIZON_DAYS = 90;

/**
 * Jours où chercher un créneau, bornes incluses : à partir de « pas avant » (ou d'aujourd'hui),
 * jusqu'à la date limite, ou `horizonDays` jours plus loin sans date limite ; jamais au-delà de MAX_HORIZON_DAYS.
 * Null si la fenêtre est vide.
 */
export function searchWindow(task: FlexTask, s: Settings, today: string): { from: string; lastDay: string } | null {
  const from = task.earliest && task.earliest > today ? task.earliest : today;
  const wanted = task.deadline ?? addDays(from, s.horizonDays - 1);
  const cap = addDays(today, MAX_HORIZON_DAYS - 1);
  const lastDay = wanted < cap ? wanted : cap;
  return lastDay < from ? null : { from, lastDay };
}

/** Dernier jour où l'une de ces tâches peut être placée : l'agenda doit être lu jusque-là. Null sans fenêtre. */
export function planningLastDay(tasks: FlexTask[], s: Settings, today: string): string | null {
  let last: string | null = null;
  for (const t of tasks) {
    const w = searchWindow(t, s, today);
    if (w && (!last || w.lastDay > last)) last = w.lastDay;
  }
  return last;
}

/**
 * Premier créneau libre assez long pour la tâche, dans sa fenêtre de recherche (voir `searchWindow`).
 * Renvoie null si rien ne rentre : c'est alors à l'utilisateur de décider.
 */
export function findSlot(task: FlexTask, busy: Busy[], s: Settings, now: number, today: string): Interval | null {
  const window = searchWindow(task, s, today);
  if (!window) return null;
  const { from, lastDay } = window;
  const days = daysBetween(from, lastDay) + 1;
  // Une petite tâche autorisée pendant les cours ignore les cours (et leur marge), pas le reste.
  const blocking = fitsDuringSchool(task, s) ? busy.filter((b) => b.kind !== "school") : busy;
  const free = freeSlots(allowedWindows(from, days, s), blocking, s);
  const need = task.durationMin * MIN;
  for (const slot of free) {
    const start = Math.max(slot.start, roundUp(now, 15));
    if (slot.end - start >= need) return { start, end: start + need };
  }
  return null;
}

export type Move =
  | { kind: "moved"; taskId: string; title: string; from: Interval | null; to: Interval }
  | { kind: "needs_user"; taskId: string; title: string; reason: "no_slot" | "too_many_postpones" };

/**
 * Un nouvel élément fixe arrive : les tâches flexibles qu'il chevauche sont replacées
 * dans le prochain créneau libre avant leur date limite.
 */
export function resolveConflicts(
  incoming: Interval,
  busy: Busy[],
  tasks: Map<string, FlexTask>,
  s: Settings,
  now: number,
  today: string,
): Move[] {
  const moves: Move[] = [];
  const clashing = busy.filter((b) => b.kind === "flexible" && overlaps(b, incoming));
  // Les plus importantes choisissent leur créneau en premier.
  clashing.sort((a, b) => (tasks.get(b.id)?.priority ?? 0) - (tasks.get(a.id)?.priority ?? 0));
  let current = busy.filter((b) => !clashing.includes(b));
  current.push({ ...incoming, id: "__incoming__", title: "", kind: "fixed" });
  for (const c of clashing) {
    const task = tasks.get(c.id);
    if (!task) continue;
    const slot = findSlot(task, current, s, now, today);
    if (!slot) {
      moves.push({ kind: "needs_user", taskId: task.id, title: task.title, reason: "no_slot" });
      continue;
    }
    moves.push({ kind: "moved", taskId: task.id, title: task.title, from: { start: c.start, end: c.end }, to: slot });
    current = [...current, { ...slot, id: task.id, title: task.title, kind: "flexible" }];
  }
  return moves;
}

/**
 * Bilan du soir : chaque tâche non cochée passe au prochain jour qui a de la place,
 * avec une priorité plus haute. Après `maxPostpones` reports, on demande à l'utilisateur.
 */
export function rollover(
  unfinished: FlexTask[],
  busy: Busy[],
  s: Settings,
  now: number,
  tomorrow: string,
): Move[] {
  const moves: Move[] = [];
  const ids = new Set(unfinished.map((t) => t.id));
  let current = busy.filter((b) => !ids.has(b.id));
  const ordered = [...unfinished].sort((a, b) => b.priority + b.postponeCount - (a.priority + a.postponeCount));
  for (const t of ordered) {
    if (t.postponeCount + 1 >= s.maxPostpones) {
      moves.push({ kind: "needs_user", taskId: t.id, title: t.title, reason: "too_many_postpones" });
      continue;
    }
    const slot = findSlot({ ...t, earliest: tomorrow }, current, s, now, tomorrow);
    if (!slot) {
      moves.push({ kind: "needs_user", taskId: t.id, title: t.title, reason: "no_slot" });
      continue;
    }
    moves.push({ kind: "moved", taskId: t.id, title: t.title, from: null, to: slot });
    current = [...current, { ...slot, id: t.id, title: t.title, kind: "flexible" }];
  }
  return moves;
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}

function roundUp(ms: number, minutes: number): number {
  const step = minutes * MIN;
  return Math.ceil(ms / step) * step;
}
