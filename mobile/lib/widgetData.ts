// Logique pure du widget « To-do du jour » (ELIO-25) : ce que l'app écrit dans l'App Group pour le widget,
// et la file des cases cochées depuis le widget. Testée dans tests/widgetData.test.ts.
// Les données passent par UserDefaults (plist) : aucune valeur null, seulement chaînes, nombres, booléens, tableaux.

import { buildTimeline, isPast } from "./timeline";
import type { Parcel, TodayPlan } from "./types";

/** Nom du widget : le même que dans app.json (plugin expo-widgets) et dans widgets/TodayWidget.tsx. */
export const WIDGET_NAME = "TodayWidget";

/** Le grand widget affiche 6 lignes ; on n'en garde pas plus. */
export const MAX_WIDGET_ITEMS = 6;
/** Au-delà, un titre est coupé : une ligne de widget n'en montre de toute façon pas plus. */
export const MAX_TITLE_CHARS = 60;
export const MAX_WIDGET_PARCELS = 2;

/** task : tâche à cocher (cyan) ; school : cours (violet) ; event : rendez-vous (gris). */
export type WidgetItemKind = "task" | "school" | "event";

export type WidgetItem = { id: string; title: string; time: string; kind: WidgetItemKind; done: boolean };

/** Une case cochée ou décochée dans le widget, en attente d'être envoyée au serveur. */
export type WidgetToggle = { id: string; done: boolean };

export type WidgetProps = {
  /** Jour affiché "AAAA-MM-JJ" ; "" quand il n'y a rien à montrer (déconnecté, ou jour passé). */
  date: string;
  items: WidgetItem[];
  /** Éléments de la journée qui ne tiennent pas dans les MAX_WIDGET_ITEMS lignes. */
  more: number;
  /** Colis attendus aujourd'hui. */
  parcels: string[];
  /** Cases touchées dans le widget, pas encore envoyées au serveur. */
  pending: WidgetToggle[];
};

export const EMPTY_WIDGET: WidgetProps = { date: "", items: [], more: 0, parcels: [], pending: [] };

const shorten = (s: string, max: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};

/**
 * Ce qui reste à faire : tâches pas encore cochées et rendez-vous pas encore finis à l'heure `now` ("HH:MM"),
 * dans l'ordre de la journée. Une tâche en retard reste affichée tant qu'elle n'est pas faite.
 */
export function selectWidgetItems(
  plan: Pick<TodayPlan, "events" | "tasks">,
  now: string,
  max = MAX_WIDGET_ITEMS,
): { items: WidgetItem[]; more: number } {
  const remaining = buildTimeline(plan).filter((i) => (i.type === "task" ? !i.done : !isPast(i, now)));
  const items = remaining.slice(0, max).map(
    (i): WidgetItem =>
      i.type === "task"
        ? { id: i.id, title: shorten(i.title, MAX_TITLE_CHARS), time: i.time, kind: "task", done: false }
        : { id: i.key, title: shorten(i.title, MAX_TITLE_CHARS), time: i.time, kind: i.kind === "school" ? "school" : "event", done: false },
  );
  return { items, more: remaining.length - items.length };
}

/** Colis du jour : en cours de livraison, ou attendus aujourd'hui et pas encore reçus. */
export function parcelsForDay(parcels: Parcel[], date: string, max = MAX_WIDGET_PARCELS): string[] {
  return parcels
    .filter((p) => p.status !== "delivered" && (p.status === "out_for_delivery" || p.expectedDate === date))
    .slice(0, max)
    .map((p) => shorten(p.label, 40));
}

/** Applique au widget les cases touchées pas encore confirmées par le serveur. */
export function applyPending(items: WidgetItem[], pending: WidgetToggle[]): WidgetItem[] {
  if (!pending.length) return items;
  const state = new Map(pending.map((t) => [t.id, t.done]));
  return items.map((i) => (i.kind === "task" && state.has(i.id) ? { ...i, done: state.get(i.id)! } : i));
}

/** Données complètes du widget pour la journée `plan`, à l'heure `now` ("HH:MM"). */
export function buildWidgetProps(plan: TodayPlan, parcels: Parcel[], now: string, pending: WidgetToggle[] = []): WidgetProps {
  const { items, more } = selectWidgetItems(plan, now);
  return { date: plan.date, items: applyPending(items, pending), more, parcels: parcelsForDay(parcels, plan.date), pending };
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
function wallClockMs(t: Date, tz: string): number {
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
