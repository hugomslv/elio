// Pont entre l'app et le widget « To-do du jour » (ELIO-25), via expo-widgets et l'App Group group.ch.elio.app.
// Le widget a besoin d'un build EAS : dans Expo Go (et sur Android ou le web), le module natif n'est pas chargé
// et toutes ces fonctions ne font rien.

import Constants, { ExecutionEnvironment } from "expo-constants";
import type { Widget } from "expo-widgets";
import { Platform } from "react-native";
import { api, ApiError } from "./api";
import { localTime } from "./format";
import type { Parcel, TodayPlan } from "./types";
import {
  buildWidgetProps,
  EMPTY_WIDGET,
  flushPending,
  readPending,
  widgetTimeline,
  withoutSent,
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
/** Augmente à chaque vidage : une écriture commencée avant une déconnexion est abandonnée. */
let generation = 0;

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
export async function flushWidgetToggles(): Promise<void> {
  if (!widget) return;
  try {
    const pending = readPending(await widget.getTimeline());
    if (!pending.length) return;
    const handled = await flushPending(pending, (t: WidgetToggle) => api.setTaskDone(t.id, t.done), isPermanent);
    if (!handled.length) return;
    // On relit : une case a pu être touchée pendant l'envoi, elle doit rester en file.
    const entries = await widget.getTimeline();
    widget.updateTimeline(
      entries.map((e) => ({ date: e.date, props: { ...e.props, pending: withoutSent(readPending([e]), handled) } })),
    );
  } catch {
    // Le widget ne doit jamais empêcher l'app de charger la journée.
  }
}

/** Recharge les colis du jour pour le widget (Gmail pas relié : aucun colis). */
export async function refreshWidgetParcels(): Promise<void> {
  if (!widget) return;
  const started = generation;
  const parcels = await api.parcels().catch(() => parcelsCache);
  if (started === generation) parcelsCache = parcels;
}

/** Écrit la journée dans le widget et lui demande de se redessiner. */
export async function writeWidget(plan: TodayPlan): Promise<void> {
  if (!widget) return;
  const started = generation;
  try {
    const now = new Date();
    const pending = readPending(await widget.getTimeline());
    if (started !== generation) return;
    widget.updateTimeline(widgetTimeline(buildWidgetProps(plan, parcelsCache, localTime(now), pending), now));
  } catch {
    // Rien de grave : le widget garde l'état précédent.
  }
}

/** Vide le widget (déconnexion) : plus aucune tâche visible sur l'écran d'accueil. */
export function clearWidget(): void {
  if (!widget) return;
  generation += 1;
  parcelsCache = [];
  try {
    widget.updateSnapshot(EMPTY_WIDGET);
  } catch {
    // Rien à faire.
  }
}
