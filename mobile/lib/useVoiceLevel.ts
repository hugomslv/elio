// Niveau de la voix pendant que tu parles à Elio, pour faire danser la mascotte et son halo.
// La dictée passe par le micro du clavier iOS : l'app n'enregistre rien elle-même. Un enregistrement
// en parallèle pour mesurer le volume entrerait en conflit avec la dictée (le système coupe l'un ou
// l'autre) et ne mesurerait de toute façon rien pendant qu'elle tourne. On simule donc un niveau :
// une respiration douce, et un sursaut à chaque mot dicté qui arrive dans la saisie.
// Dans un build natif, la vraie dictée (lib/useDictation.ts) fournit le vrai volume et remplace cette simulation.
// Le niveau vit dans une valeur partagée Reanimated : aucun rendu React à chaque image.

import { useEffect, useRef } from "react";
import { cancelAnimation, useSharedValue, withRepeat, withSequence, withTiming, type SharedValue } from "react-native-reanimated";

/** Respiration douce entre deux mots. */
const breathe = () => withRepeat(withSequence(withTiming(0.2, { duration: 1100 }), withTiming(0.06, { duration: 1100 })), -1);

export function useVoiceLevel(active: boolean, draft: string): SharedValue<number> {
  const level = useSharedValue(0);

  useEffect(() => {
    if (!active) return;
    level.value = breathe();
    return () => {
      cancelAnimation(level);
      level.value = withTiming(0, { duration: 300 });
    };
  }, [active, level]);

  // Chaque mot dicté fait sautiller le halo.
  const length = draft.length;
  const previous = useRef(length);
  useEffect(() => {
    const grew = length > previous.current;
    previous.current = length;
    if (!active || !grew) return;
    level.value = withSequence(withTiming(0.7, { duration: 90 }), withTiming(0.12, { duration: 650 }), breathe());
  }, [active, length, level]);

  return level;
}
