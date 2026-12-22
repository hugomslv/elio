// La journée (GET /api/tasks) : chargement, rafraîchissement et cochage optimiste.
// Chaque changement est recopié dans le widget « To-do du jour » (lib/widget.ts, ELIO-25).

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { api, ApiError } from "./api";
import { withTaskDone } from "./timeline";
import { CELEBRATED_KEY, celebrationFor, type Celebration } from "./streak";
import type { Streak, TodayPlan } from "./types";
import { useIphone } from "./iphone";
import { dropTaskNudges } from "./nudgeDevice";
import { useProfile } from "./profile";
import { clearWidget, dropWidgetToggle, flushWidgetToggles, onWidgetPress, refreshWidgetParcels, writeWidget } from "./widget";

type TodayState = {
  plan: TodayPlan | null;
  error: string | null;
  refreshing: boolean;
  /** Recharge la journée. `pull` affiche le spinner du tirer-pour-rafraîchir. */
  refresh: (pull?: boolean) => Promise<void>;
  toggle: (id: string, done: boolean) => void;
  /** Enregistre une case cochée ailleurs que dans la journée affichée, et met la série à jour. L'échec est à montrer par l'appelant. */
  saveDone: (id: string, done: boolean) => Promise<void>;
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
  /** Numéro du dernier cochage et de la dernière lecture : une réponse dépassée est ignorée. */
  const tickSeq = useRef(0);
  const readSeq = useRef(0);
  /** Cochages en route : une lecture faite pendant ce temps peut ne pas les contenir. */
  const pending = useRef(0);
  const reread = useRef(false);
  const celebrated = useRef(new Set<string>());
  useEffect(() => {
    AsyncStorage.getItem(CELEBRATED_KEY).then((v) => v?.split(",").forEach((k) => celebrated.current.add(k)), () => undefined);
  }, []);

  const applyStreak = useCallback((next: Streak) => {
    streakRef.current = next;
    setStreak(next);
  }, []);

  const refreshStreak = useCallback(async () => {
    if (pending.current) {
      reread.current = true;
      return;
    }
    const read = ++readSeq.current;
    const tick = tickSeq.current;
    const next = await api.streak();
    // Un cochage parti entre-temps apporte lui-même la série à jour.
    if (read === readSeq.current && tick === tickSeq.current) applyStreak(next);
  }, [applyStreak]);

  const { sync: syncIphone } = useIphone();
  const saveDone = useCallback(async (id: string, done: boolean) => {
    // Cochée : plus de « C'est fait, boss ? » à son sujet (ELIO-56), même si l'app est fermée juste après.
    if (done) void dropTaskNudges(id).catch(() => undefined);
    const known = streakRef.current;
    const tick = ++tickSeq.current;
    // Deux cochages en même temps : aucune des deux réponses n'est sûre de contenir l'autre.
    if (pending.current++) reread.current = true;
    try {
      const { streak: next } = await api.setTaskDone(id, done);
      // Tâche venue d'un rappel de l'iPhone : il se coche aussi, sans attendre la prochaine ouverture.
      void syncIphone();
      if (!next) {
        reread.current = true;
        return;
      }
      if (tick === tickSeq.current) applyStreak(next);
      const kind = done ? celebrationFor(known, next) : null;
      const key = `${next.today}:${kind}`;
      if (!kind || celebrated.current.has(key)) return;
      celebrated.current.add(key);
      // Seules les fêtes du jour sont gardées.
      AsyncStorage.setItem(CELEBRATED_KEY, [...celebrated.current].filter((k) => k.startsWith(next.today)).join(",")).catch(() => undefined);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setCelebration({ kind, streak: next });
    } catch (err) {
      reread.current = true;
      throw err;
    } finally {
      if (--pending.current === 0 && reread.current) {
        reread.current = false;
        refreshStreak().catch(() => undefined);
      }
    }
  }, [applyStreak, refreshStreak, syncIphone]);

  const refresh = useCallback(async (pull = false) => {
    if (pull) setRefreshing(true);
    try {
      // Les cases cochées dans le widget partent d'abord, pour que la journée rechargée les contienne.
      await flushWidgetToggles();
      // La série est un plus : la journée s'affiche sans l'attendre.
      refreshStreak().catch(() => undefined);
      const [next] = await Promise.all([api.today(), refreshWidgetParcels()]);
      setPlan(next);
      setError(null);
      // La journée s'affiche tout de suite ; elle n'est relue que si l'iPhone apporte du nouveau (ELIO-51).
      if (await syncIphone()) setPlan(await api.today());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Impossible de charger ta journée.");
    } finally {
      if (pull) setRefreshing(false);
    }
  }, [refreshStreak, syncIphone]);

  const toggle = useCallback((id: string, done: boolean) => {
    const before = planRef.current;
    if (!before) return;
    setPlan(withTaskDone(before, id, done));
    void dropWidgetToggle(id);
    if (done) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    else Haptics.selectionAsync();
    saveDone(id, done).catch(() => {
      // Échec : on remet la case dans son état d'origine.
      setPlan((p) => (p ? withTaskDone(p, id, !done) : p));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError("La tâche n'a pas pu être mise à jour. Réessaie.");
    });
  }, [saveDone]);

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
    () => ({ plan, error, refreshing, refresh, toggle, saveDone, streak, refreshStreak, celebration, dismissCelebration }),
    [plan, error, refreshing, refresh, toggle, saveDone, streak, refreshStreak, celebration, dismissCelebration],
  );
  return <TodayContext.Provider value={value}>{children}</TodayContext.Provider>;
}

export function useToday(): TodayState {
  const ctx = useContext(TodayContext);
  if (!ctx) throw new Error("useToday doit être utilisé sous <TodayProvider>");
  return ctx;
}
