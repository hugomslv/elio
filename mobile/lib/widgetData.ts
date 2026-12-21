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

/** Prochain minuit local après `now` : la journée affichée n'est plus valable. */
export function nextMidnight(now: Date): Date {
  const d = new Date(now);
  d.setHours(24, 0, 0, 0);
  return d;
}

/**
 * Entrées de la timeline du widget : la journée maintenant, puis un widget vide à minuit (« Ouvre Elio »),
 * pour ne jamais montrer la to-do d'hier.
 */
export function widgetTimeline(props: WidgetProps, now: Date): { date: Date; props: WidgetProps }[] {
  return [
    { date: now, props },
    { date: nextMidnight(now), props: EMPTY_WIDGET },
  ];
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
