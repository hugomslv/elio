// Pont entre l'app et le widget « To-do du jour » (ELIO-25), via expo-widgets et l'App Group group.ch.elio.app.
// Le widget a besoin d'un build EAS : dans Expo Go (et sur Android ou le web), le module natif n'est pas chargé
// et toutes ces fonctions ne font rien.

import Constants, { ExecutionEnvironment } from "expo-constants";
import type { Widget } from "expo-widgets";
import { Platform } from "react-native";
import { api, ApiError } from "./api";
import type { Parcel, TodayPlan } from "./types";
import {
  EMPTY_WIDGET,
  flushPending,
  readPending,
  widgetTimeline,
  withoutSent,
  withoutTask,
  type WidgetProps,
  type WidgetToggle,
} from "./widgetData";

/** Le widget existe seulement dans un vrai build iOS (développement, TestFlight, App Store). */
export const WIDGET_AVAILABLE = Platform.OS === "ios" && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

function loadWidget(): Widget<WidgetProps> | null {
  if (!WIDGET_AVAILABLE) return null;
  try {
    // Import protégé : un build fait avant l'ajout du widget n'a pas le module natif.
    return require("../widgets/TodayWidget").default as Widget<WidgetProps>;
  } catch {
    return null;
  }
}

const widget = loadWidget();

/** Derniers colis connus, réutilisés quand on coche une tâche (pas besoin de les recharger). */
let parcelsCache: Parcel[] = [];
/** Augmente à chaque vidage (déconnexion) : une opération commencée pour l'ancien compte est abandonnée. */
let generation = 0;
/**
 * Toutes les lectures-écritures du stockage du widget passent l'une après l'autre : sans ça, un envoi
 * de la file et une recopie de la journée pourraient s'écraser, ou deux envois partir en double.
 */
let queue: Promise<void> = Promise.resolve();

function serial(task: (w: Widget<WidgetProps>) => Promise<void> | void): Promise<void> {
  const w = widget;
  if (!w) return Promise.resolve();
  const run = queue.then(async () => {
    try {
      await task(w);
    } catch {
      // Le widget ne doit jamais empêcher l'app de marcher : il garde son état précédent.
    }
  });
  queue = run;
  return run;
}

/** Remplace la file des cases touchées dans toutes les entrées du widget. */
async function rewritePending(w: Widget<WidgetProps>, edit: (pending: WidgetToggle[]) => WidgetToggle[]) {
  const entries = await w.getTimeline();
  const pending = readPending(entries);
  const next = edit(pending);
  if (next.length === pending.length) return;
  w.updateTimeline(entries.map((e) => ({ date: e.date, props: { ...e.props, pending: next } })));
}

/** Écoute les cases cochées dans le widget pendant que l'app tourne (sinon, elles attendent le prochain lancement). */
export function onWidgetPress(listener: () => void): () => void {
  if (!widget) return () => {};
  const { addUserInteractionListener } = require("expo-widgets") as typeof import("expo-widgets");
  const sub = addUserInteractionListener(listener);
  return () => sub.remove();
}

/** Refus définitif du serveur : inutile de renvoyer cette case plus tard. */
const isPermanent = (err: unknown) => err instanceof ApiError && err.status >= 400 && err.status < 500 && ![401, 408, 429].includes(err.status);

/**
 * Envoie au serveur les cases cochées depuis le widget et les retire de la file.
 * À appeler avant de recharger la journée, pour que le serveur les ait déjà.
 */
export function flushWidgetToggles(): Promise<void> {
  const started = generation;
  return serial(async (w) => {
    if (started !== generation) return;
    const pending = readPending(await w.getTimeline());
    if (!pending.length) return;
    // Après une déconnexion, plus rien ne part : la file appartenait à l'ancien compte.
    const handled = await flushPending(
      pending,
      (t: WidgetToggle) => (started === generation ? api.setTaskDone(t.id, t.done) : Promise.reject(new Error("déconnecté"))),
      isPermanent,
    );
    if (!handled.length || started !== generation) return;
    // Une case retouchée pendant l'envoi (autre état) reste en file.
    await rewritePending(w, (p) => withoutSent(p, handled));
  });
}

/** Cochée ou décochée dans l'app : une touche plus ancienne dans le widget ne doit plus l'écraser. */
export function dropWidgetToggle(id: string): Promise<void> {
  const started = generation;
  return serial(async (w) => {
    if (started === generation) await rewritePending(w, (p) => withoutTask(p, id));
  });
}

/** Recharge les colis du jour pour le widget (Gmail pas relié : aucun colis). */
export async function refreshWidgetParcels(): Promise<void> {
  if (!widget) return;
  const started = generation;
  const parcels = await api.parcels().catch(() => parcelsCache);
  if (started === generation) parcelsCache = parcels;
}

/** Écrit la journée dans le widget (minuit dans le fuseau `tz` de l'utilisateur) et le redessine. */
export function writeWidget(plan: TodayPlan, tz?: string | null): Promise<void> {
  const started = generation;
  return serial(async (w) => {
    if (started !== generation) return;
    const pending = readPending(await w.getTimeline());
    if (started !== generation) return;
    w.updateTimeline(widgetTimeline(plan, parcelsCache, pending, new Date(), tz));
  });
}

/** Vide le widget (déconnexion) : plus aucune tâche visible sur l'écran d'accueil, file comprise. */
export function clearWidget(): void {
  if (!widget) return;
  generation += 1;
  parcelsCache = [];
  serial((w) => w.updateSnapshot(EMPTY_WIDGET));
}
