// Logique pure du widget (ELIO-25, refait au niveau de la planche en ELIO-47) : ce que l'app écrit dans
// l'App Group pour le widget, et la file des cases cochées depuis le widget. Testée dans tests/widgetData.test.ts.
// Deux tailles comme sur la maquette : la to-do en moyen et en grand, le prochain rendez-vous en petit.
// Les données passent par UserDefaults (plist) : aucune valeur null, seulement chaînes, nombres, booléens, tableaux.

import { buildTimeline, endTime, isPast } from "./timeline";
import type { Parcel, TodayPlan } from "./types";

/** Nom du widget : le même que dans app.json (plugin expo-widgets) et dans widgets/TodayWidget.tsx. */
export const WIDGET_NAME = "TodayWidget";

/** Le grand widget affiche 8 cases ; on n'en garde pas plus. */
export const MAX_WIDGET_TASKS = 8;
/** Le petit widget montre le prochain élément de la journée, puis le suivant. */
export const MAX_WIDGET_NEXT = 2;
/** Au-delà, un titre est coupé : une ligne de widget n'en montre de toute façon pas plus. */
export const MAX_TITLE_CHARS = 60;
export const MAX_WIDGET_PARCELS = 2;

/** Une case de la to-do du jour. */
export type WidgetTask = { id: string; title: string; time: string; done: boolean };

/** task : tâche placée (cyan) ; school : cours (violet) ; event : rendez-vous (gris). */
export type WidgetNextKind = "task" | "school" | "event";

/** Un élément à venir, pour le petit widget « Prochain ». */
export type WidgetNext = { title: string; time: string; end: string; kind: WidgetNextKind };

/** Une case cochée ou décochée dans le widget, en attente d'être envoyée au serveur. */
export type WidgetToggle = { id: string; done: boolean };

export type WidgetProps = {
  /** Jour affiché "AAAA-MM-JJ" ; "" quand il n'y a rien à montrer (déconnecté, ou jour passé). */
  date: string;
  /** To-do du jour, faites comprises (barrées), dans l'ordre de la journée. */
  tasks: WidgetTask[];
  /** Tâches du jour qui ne tiennent pas dans les MAX_WIDGET_TASKS cases… */
  moreTasks: number;
  /** … dont celles déjà faites (pour le compteur « 2 / 7 »). */
  moreDone: number;
  /** Ce qui vient ensuite (rendez-vous, cours ou tâche pas faite). */
  next: WidgetNext[];
  /** Colis attendus aujourd'hui. */
  parcels: string[];
  /** Cases touchées dans le widget, pas encore envoyées au serveur. */
  pending: WidgetToggle[];
};

export const EMPTY_WIDGET: WidgetProps = { date: "", tasks: [], moreTasks: 0, moreDone: 0, next: [], parcels: [], pending: [] };

const shorten = (s: string, max: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

/**
 * Cases de la to-do : toutes les tâches du jour, dans l'ordre de la journée. S'il y en a trop,
 * on garde d'abord celles qui restent à faire ; le reste est compté (et combien sont faites).
 */
export function selectWidgetTasks(
  plan: Pick<TodayPlan, "tasks">,
  max = MAX_WIDGET_TASKS,
): { tasks: WidgetTask[]; moreTasks: number; moreDone: number } {
  const ordered = buildTimeline({ events: [], tasks: plan.tasks }).filter((i) => i.type === "task");
  const keep = new Set([...ordered.filter((t) => !t.done), ...ordered.filter((t) => t.done)].slice(0, max).map((t) => t.id));
  const tasks = ordered
    .filter((t) => keep.has(t.id))
    .map((t): WidgetTask => ({ id: t.id, title: shorten(t.title, MAX_TITLE_CHARS), time: t.time, done: t.done }));
  const hidden = ordered.filter((t) => !keep.has(t.id));
  return { tasks, moreTasks: hidden.length, moreDone: hidden.filter((t) => t.done).length };
}

/**
 * Ce qui vient à l'heure `now` ("HH:MM") : rendez-vous et cours pas encore finis, tâches pas encore faites,
 * dans l'ordre de la journée. Une tâche en retard reste « prochaine » tant qu'elle n'est pas faite.
 */
export function selectWidgetNext(plan: Pick<TodayPlan, "events" | "tasks">, now: string, max = MAX_WIDGET_NEXT): WidgetNext[] {
  return buildTimeline(plan)
    .filter((i) => (i.type === "task" ? !i.done : !isPast(i, now)))
    .slice(0, max)
    .map((i) => ({
      title: shorten(i.title, MAX_TITLE_CHARS),
      time: i.time,
      end: endTime(i),
      kind: i.type === "task" ? "task" : i.kind === "school" ? "school" : "event",
    }));
}

/** Colis du jour : en cours de livraison, ou attendus aujourd'hui et pas encore reçus. */
export function parcelsForDay(parcels: Parcel[], date: string, max = MAX_WIDGET_PARCELS): string[] {
  return parcels
    .filter((p) => p.status !== "delivered" && (p.status === "out_for_delivery" || p.expectedDate === date))
    .slice(0, max)
    .map((p) => shorten(p.label, 40));
}

/** Applique au widget les cases touchées pas encore confirmées par le serveur. */
export function applyPending<T extends { id: string; done: boolean }>(tasks: T[], pending: WidgetToggle[]): T[] {
  if (!pending.length) return tasks;
  const state = new Map(pending.map((t) => [t.id, t.done]));
  return tasks.map((t) => (state.has(t.id) ? { ...t, done: state.get(t.id)! } : t));
}

/** Données complètes du widget pour la journée `plan`, à l'heure `now` ("HH:MM"). */
export function buildWidgetProps(plan: TodayPlan, parcels: Parcel[], now: string, pending: WidgetToggle[] = []): WidgetProps {
  const { tasks, moreTasks, moreDone } = selectWidgetTasks(plan);
  return {
    date: plan.date,
    tasks: applyPending(tasks, pending),
    moreTasks,
    moreDone,
    // Une tâche cochée dans le widget, pas encore envoyée, n'est plus « prochaine » dans le petit.
    next: selectWidgetNext({ events: plan.events, tasks: applyPending(plan.tasks, pending) }, now),
    parcels: parcelsForDay(parcels, plan.date),
    pending,
  };
}

/**
 * Lit la file des cases touchées dans ce que le widget a gardé (toutes ses entrées).
 * Les données viennent du stockage partagé : on vérifie leur forme. À plusieurs touches sur la même tâche,
 * la dernière l'emporte.
 */
export function readPending(entries: { props?: unknown }[]): WidgetToggle[] {
  const last = new Map<string, boolean>();
  for (const entry of entries) {
    const pending = (entry.props as { pending?: unknown } | undefined)?.pending;
    if (!Array.isArray(pending)) continue;
    for (const t of pending) {
      if (t && typeof t === "object" && typeof t.id === "string" && t.id && typeof t.done === "boolean") {
        last.delete(t.id);
        last.set(t.id, t.done);
      }
    }
  }
  return [...last].map(([id, done]) => ({ id, done }));
}

/**
 * Retire de la file les cases bien envoyées au serveur. Une case retouchée entre-temps (autre état) reste en file.
 */
export function withoutSent(pending: WidgetToggle[], sent: WidgetToggle[]): WidgetToggle[] {
  const done = new Set(sent.map((t) => `${t.id}:${t.done}`));
  return pending.filter((t) => !done.has(`${t.id}:${t.done}`));
}

/** Date et heure murales de `t` dans le fuseau `tz`, lues comme si c'était de l'UTC (en ms). */
export function wallClockMs(t: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(t);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Jour "AAAA-MM-JJ" et heure "HH:MM" de `now` dans le fuseau de l'utilisateur (profil), celui du serveur
 * pour la journée. Sans fuseau, ou si l'appareil ne le connaît pas, on prend celui de l'appareil.
 */
export function zonedClock(now: Date, tz?: string | null): { date: string; time: string } {
  let d: Date;
  try {
    d = tz ? new Date(wallClockMs(now, tz)) : new Date(NaN);
  } catch {
    d = new Date(NaN);
  }
  if (Number.isNaN(d.getTime())) {
    return {
      date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
      time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
    };
  }
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
  };
}

/** Prochain minuit après `now` dans le fuseau `tz` (changements d'heure compris) ; à défaut, minuit de l'appareil. */
export function nextMidnight(now: Date, tz?: string | null): Date {
  const deviceMidnight = () => {
    const d = new Date(now);
    d.setHours(24, 0, 0, 0);
    return d;
  };
  if (!tz) return deviceMidnight();
  try {
    const [y, m, d] = zonedClock(now, tz).date.split("-").map(Number);
    const wall = Date.UTC(y, m - 1, d + 1);
    // Décalage du fuseau à cet instant ; deux passes suffisent autour d'un changement d'heure.
    let t = wall - (wallClockMs(new Date(wall), tz) - wall);
    t = wall - (wallClockMs(new Date(t), tz) - t);
    return Number.isNaN(t) || t <= now.getTime() ? deviceMidnight() : new Date(t);
  } catch {
    return deviceMidnight();
  }
}

/**
 * Entrées de la timeline du widget : la journée maintenant, puis un widget vide à minuit (« Ouvre Elio »),
 * pour ne jamais montrer la to-do d'hier. Une journée qui n'est plus celle d'aujourd'hui dans le fuseau de
 * l'utilisateur (app restée ouverte après minuit) n'est pas affichée. Les cases en file sont toujours gardées.
 */
export function widgetTimeline(
  plan: TodayPlan,
  parcels: Parcel[],
  pending: WidgetToggle[],
  now: Date,
  tz?: string | null,
): { date: Date; props: WidgetProps }[] {
  const clock = zonedClock(now, tz);
  const props = plan.date === clock.date ? buildWidgetProps(plan, parcels, clock.time, pending) : { ...EMPTY_WIDGET, pending };
  return [
    { date: now, props },
    { date: nextMidnight(now, tz), props: EMPTY_WIDGET },
  ];
}

/** Retire de la file les cases d'une tâche : cochée ou décochée dans l'app, c'est ce geste-là qui compte. */
export function withoutTask(pending: WidgetToggle[], id: string): WidgetToggle[] {
  return pending.filter((t) => t.id !== id);
}

/**
 * Envoie au serveur les cases touchées dans le widget, une par une. Renvoie celles à retirer de la file :
 * envoyées, ou refusées pour de bon (`isPermanent`, ex. tâche supprimée entre-temps). Les autres échecs
 * (hors ligne, serveur indisponible) restent en file pour la prochaine fois.
 */
export async function flushPending(
  pending: WidgetToggle[],
  send: (t: WidgetToggle) => Promise<unknown>,
  isPermanent: (err: unknown) => boolean,
): Promise<WidgetToggle[]> {
  const handled: WidgetToggle[] = [];
  for (const t of pending) {
    try {
      await send(t);
      handled.push(t);
    } catch (err) {
      if (isPermanent(err)) handled.push(t);
    }
  }
  return handled;
}
