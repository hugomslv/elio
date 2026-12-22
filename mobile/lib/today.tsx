// La journée (GET /api/tasks) : chargement, rafraîchissement et cochage optimiste.
// Chaque changement est recopié dans le widget « To-do du jour » (lib/widget.ts, ELIO-25).

import * as Haptics from "expo-haptics";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { api, ApiError } from "./api";
import { withTaskDone } from "./timeline";
import { celebrationFor, type Celebration } from "./streak";
import type { Streak, TodayPlan } from "./types";
import { useProfile } from "./profile";
import { clearWidget, dropWidgetToggle, flushWidgetToggles, onWidgetPress, refreshWidgetParcels, writeWidget } from "./widget";

type TodayState = {
  plan: TodayPlan | null;
  error: string | null;
  refreshing: boolean;
  /** Recharge la journée. `pull` affiche le spinner du tirer-pour-rafraîchir. */
  refresh: (pull?: boolean) => Promise<void>;
  toggle: (id: string, done: boolean) => void;
  /** La série de jours tenus (ELIO-42) ; null tant qu'elle n'a pas pu être lue. */
  streak: Streak | null;
  /** Relit la série ; l'erreur est à montrer par l'écran qui en dépend. */
  refreshStreak: () => Promise<void>;
  /** Jour tenu ou journée parfaite à fêter, une fois par jour chacun. */
  celebration: Celebration | null;
  dismissCelebration: () => void;
};

const TodayContext = createContext<TodayState | null>(null);

export function TodayProvider({ children }: { children: ReactNode }) {
  const [plan, setPlan] = useState<TodayPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const planRef = useRef<TodayPlan | null>(null);
  planRef.current = plan;

  const [streak, setStreak] = useState<Streak | null>(null);
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const streakRef = useRef<Streak | null>(null);
  /** Numéro de la dernière demande : une réponse plus ancienne, arrivée en retard, est ignorée. */
  const streakSeq = useRef(0);
  const celebrated = useRef(new Set<string>());

  const applyStreak = useCallback((seq: number, next: Streak) => {
    if (seq !== streakSeq.current) return false;
    streakRef.current = next;
    setStreak(next);
    return true;
  }, []);

  const refreshStreak = useCallback(async () => {
    const seq = ++streakSeq.current;
    applyStreak(seq, await api.streak());
  }, [applyStreak]);

  const refresh = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true);
    try {
      // Les cases cochées dans le widget partent d'abord, pour que la journée rechargée les contienne.
      await flushWidgetToggles();
      // La série est un plus : la journée s'affiche même si elle ne se charge pas.
      const [next] = await Promise.all([api.today(), refreshWidgetParcels(), refreshStreak().catch(() => undefined)]);
      setPlan(next);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Impossible de charger ta journée.");
    } finally {
      if (pull) setRefreshing(false);
    }
  }, [refreshStreak]);

  const toggle = useCallback((id: string, done: boolean) => {
    const before = planRef.current;
    if (!before) return;
    setPlan(withTaskDone(before, id, done));
    void dropWidgetToggle(id);
    if (done) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    else Haptics.selectionAsync();
    const known = streakRef.current;
    const seq = ++streakSeq.current;
    api.setTaskDone(id, done).then(({ streak: next }) => {
      if (!next || !applyStreak(seq, next) || !done) return;
      const kind = celebrationFor(known, next);
      const key = `${next.today}:${kind}`;
      if (!kind || celebrated.current.has(key)) return;
      celebrated.current.add(key);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setCelebration({ kind, streak: next });
    }, () => {
      // Échec : on remet la case dans son état d'origine.
      setPlan((p) => (p ? withTaskDone(p, id, !done) : p));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError("La tâche n'a pas pu être mise à jour. Réessaie.");
      // Ce cochage a pu faire ignorer la réponse du précédent : on relit la série.
      refreshStreak().catch(() => undefined);
    });
  }, [applyStreak, refreshStreak]);

  const dismissCelebration = useCallback(() => setCelebration(null), []);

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

  const value = useMemo(
    () => ({ plan, error, refreshing, refresh, toggle, streak, refreshStreak, celebration, dismissCelebration }),
    [plan, error, refreshing, refresh, toggle, streak, refreshStreak, celebration, dismissCelebration],
  );
  return <TodayContext.Provider value={value}>{children}</TodayContext.Provider>;
}

export function useToday(): TodayState {
  const ctx = useContext(TodayContext);
  if (!ctx) throw new Error("useToday doit être utilisé sous <TodayProvider>");
  return ctx;
}
