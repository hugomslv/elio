// Dictée de l'écran Parler (ELIO-34) : écoute avec expo-speech-recognition, texte intermédiaire en direct,
// halo piloté par le vrai volume du micro, arrêt après ~1,5 s de silence, puis la phrase part chez Elio.
// La logique (états, silence, niveau) est dans lib/dictation.ts ; ici, seulement le branchement natif.

import { useCallback, useEffect, useReducer, useRef } from "react";
import { useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { dictationReducer, IDLE, transcriptOf, volumeToLevel, type DictationError, type DictationState } from "./dictation";
import { SPEECH } from "./speech";

/** Fréquence des vérifications de silence et des mesures de volume. */
const TICK_MS = 200;

export type Dictation = {
  /** Vraie dictée disponible (build natif). Sinon : micro du clavier. */
  available: boolean;
  state: DictationState;
  /** Texte entendu jusqu'ici. */
  transcript: string;
  /** Niveau de la voix (0..1) pour le halo de la mascotte. */
  level: SharedValue<number>;
  /** Commence l'écoute, ou l'arrête et envoie si elle tourne déjà. */
  toggle: () => void;
  /** Coupe tout sans rien envoyer et rend ce qui a été entendu (pour le passer au clavier). */
  cancel: () => string;
};

export function useDictation({
  onPhrase,
  onFail,
}: {
  onPhrase: (text: string) => void;
  onFail: (error: DictationError) => void;
}): Dictation {
  const [state, dispatch] = useReducer(dictationReducer, IDLE);
  const level = useSharedValue(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  const callbacks = useRef({ onPhrase, onFail });
  callbacks.current = { onPhrase, onFail };

  // Événements natifs, branchés une fois.
  useEffect(() => {
    if (!SPEECH) return;
    const subs = [
      SPEECH.addListener("start", () => dispatch({ type: "started", at: Date.now() })),
      SPEECH.addListener("result", (e) =>
        dispatch({ type: "result", transcript: e.results[0]?.transcript ?? "", isFinal: e.isFinal, at: Date.now() }),
      ),
      SPEECH.addListener("volumechange", (e) => {
        level.value = withTiming(volumeToLevel(e.value), { duration: TICK_MS });
        dispatch({ type: "volume", value: e.value, at: Date.now() });
      }),
      SPEECH.addListener("nomatch", () => dispatch({ type: "error", code: "nomatch" })),
      SPEECH.addListener("error", (e) => dispatch({ type: "error", code: e.error })),
      SPEECH.addListener("end", () => dispatch({ type: "end" })),
    ];
    return () => {
      subs.forEach((s) => s.remove());
      // Écran fermé en pleine écoute : on coupe le micro.
      SPEECH?.abort();
    };
  }, [level]);

  // Réactions aux changements d'état.
  useEffect(() => {
    switch (state.phase) {
      case "starting": {
        let cancelled = false;
        (async () => {
          if (!SPEECH) return;
          const perm = await SPEECH.requestPermissionsAsync().catch(() => null);
          if (cancelled || stateRef.current.phase !== "starting") return;
          if (!perm?.granted) return dispatch({ type: "error", code: "not-allowed" });
          if (!SPEECH.isRecognitionAvailable()) return dispatch({ type: "error", code: "service-not-allowed" });
          SPEECH.start({
            lang: "fr-FR",
            interimResults: true,
            // Écoute continue : c'est nous qui décidons quand tu as fini (silence ou appui).
            continuous: true,
            requiresOnDeviceRecognition: false,
            addsPunctuation: true,
            iosTaskHint: "dictation",
            contextualStrings: ["Elio"],
            volumeChangeEventOptions: { enabled: true, intervalMillis: TICK_MS },
          });
        })();
        return () => {
          cancelled = true;
        };
      }
      case "listening": {
        const t = setInterval(() => dispatch({ type: "tick", at: Date.now() }), TICK_MS);
        return () => clearInterval(t);
      }
      case "stopping":
        SPEECH?.stop();
        return;
      case "done":
        level.value = withTiming(0, { duration: 300 });
        callbacks.current.onPhrase(transcriptOf(state));
        dispatch({ type: "reset" });
        return;
      case "failed":
        level.value = withTiming(0, { duration: 300 });
        SPEECH?.abort();
        if (state.error) callbacks.current.onFail(state.error);
        dispatch({ type: "reset" });
        return;
      case "idle":
        level.value = withTiming(0, { duration: 300 });
        return;
    }
  }, [state.phase]);

  const toggle = useCallback(() => dispatch({ type: "press", at: Date.now() }), []);
  const cancel = useCallback(() => {
    const heard = transcriptOf(stateRef.current);
    if (stateRef.current.phase !== "idle") {
      SPEECH?.abort();
      dispatch({ type: "reset" });
    }
    return heard;
  }, []);

  return { available: SPEECH !== null, state, transcript: transcriptOf(state), level, toggle, cancel };
}
