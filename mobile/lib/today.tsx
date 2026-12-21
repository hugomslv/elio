// La journée (GET /api/tasks) : chargement, rafraîchissement et cochage optimiste.
// Chaque changement est recopié dans le widget « To-do du jour » (lib/widget.ts, ELIO-25).

import * as Haptics from "expo-haptics";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { api, ApiError } from "./api";
import { withTaskDone } from "./timeline";
import type { TodayPlan } from "./types";
import { useProfile } from "./profile";
import { clearWidget, dropWidgetToggle, flushWidgetToggles, onWidgetPress, refreshWidgetParcels, writeWidget } from "./widget";

type TodayState = {
  plan: TodayPlan | null;
  error: string | null;
  refreshing: boolean;
  /** Recharge la journée. `pull` affiche le spinner du tirer-pour-rafraîchir. */
  refresh: (pull?: boolean) => Promise<void>;
  toggle: (id: string, done: boolean) => void;
};

const TodayContext = createContext<TodayState | null>(null);

export function TodayProvider({ children }: { children: ReactNode }) {
  const [plan, setPlan] = useState<TodayPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const planRef = useRef<TodayPlan | null>(null);
  planRef.current = plan;

  const refresh = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true);
    try {
      // Les cases cochées dans le widget partent d'abord, pour que la journée rechargée les contienne.
      await flushWidgetToggles();
      const [next] = await Promise.all([api.today(), refreshWidgetParcels()]);
      setPlan(next);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Impossible de charger ta journée.");
    } finally {
      if (pull) setRefreshing(false);
    }
  }, []);

  const toggle = useCallback((id: string, done: boolean) => {
    const before = planRef.current;
    if (!before) return;
    setPlan(withTaskDone(before, id, done));
    void dropWidgetToggle(id);
    if (done) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    else Haptics.selectionAsync();
    api.setTaskDone(id, done).catch(() => {
      // Échec : on remet la case dans son état d'origine.
      setPlan((p) => (p ? withTaskDone(p, id, !done) : p));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError("La tâche n'a pas pu être mise à jour. Réessaie.");
    });
  }, []);

  useEffect(() => {
    refresh();
    // Retour au premier plan : la journée a pu changer (routines, autre appareil).
    const sub = AppState.addEventListener("change", (s) => s === "active" && refresh());
    // Case cochée dans le widget pendant que l'app tourne : on l'envoie tout de suite.
    const stopWidget = onWidgetPress(() => refresh());
    return () => {
      sub.remove();
      stopWidget();
    };
  }, [refresh]);

  // Le widget suit la journée affichée (chargement, cochage, annulation d'un cochage raté).
  // Minuit se compte dans le fuseau du profil, comme la journée du serveur.
  const timezone = useProfile().profile?.timezone ?? null;
  useEffect(() => {
    if (plan) void writeWidget(plan, timezone);
  }, [plan, timezone]);

  // Déconnexion ou changement de compte : le widget ne montre plus les tâches de ce compte.
  useEffect(() => clearWidget, []);

  const value = useMemo(() => ({ plan, error, refreshing, refresh, toggle }), [plan, error, refreshing, refresh, toggle]);
  return <TodayContext.Provider value={value}>{children}</TodayContext.Provider>;
}

export function useToday(): TodayState {
  const ctx = useContext(TodayContext);
  if (!ctx) throw new Error("useToday doit être utilisé sous <TodayProvider>");
  return ctx;
}
