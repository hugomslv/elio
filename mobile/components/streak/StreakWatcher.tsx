// Ouvre la fête d'un jour tenu, ou l'écran de reprise quand une série vient de s'arrêter (ELIO-42).
// Monté dans les onglets : une tâche se coche sur Aujourd'hui, et la série se relit à chaque retour dans l'app.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, useIsFocused } from "expo-router";
import { useEffect } from "react";
import { RESTART_SEEN_KEY, shouldOfferRestart } from "../../lib/streak";
import { useToday } from "../../lib/today";

export function StreakWatcher() {
  const focused = useIsFocused();
  const { streak, celebration } = useToday();

  useEffect(() => {
    if (focused && celebration) router.push("/streak/celebrate");
  }, [focused, celebration]);

  useEffect(() => {
    if (!focused || !streak?.broken) return;
    let active = true;
    (async () => {
      const seen = await AsyncStorage.getItem(RESTART_SEEN_KEY);
      if (!active || !shouldOfferRestart(streak, seen)) return;
      // Noté avant d'ouvrir : l'écran ne revient jamais deux fois pour la même série.
      await AsyncStorage.setItem(RESTART_SEEN_KEY, streak.broken!.day);
      if (active) router.push("/streak/restart");
    })().catch(() => undefined);
    return () => {
      active = false;
    };
  }, [focused, streak]);

  return null;
}
