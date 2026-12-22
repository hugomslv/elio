// Dictée de l'écran Parler (ELIO-34) : écoute avec expo-speech-recognition, texte intermédiaire en direct,
// halo piloté par le vrai volume du micro, arrêt après ~1,5 s de silence, puis la phrase part chez Elio.
// La logique (états, silence, niveau) est dans lib/dictation.ts ; ici, seulement le branchement natif.

import { useCallback, useEffect, useReducer, useRef } from "react";
import { AppState } from "react-native";
import { useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { dictationReducer, IDLE, transcriptOf, volumeToLevel, type DictationError, type DictationState } from "./dictation";
import { SPEECH } from "./speech";

/** Fréquence des vérifications de silence et des mesures de volume. */
const TICK_MS = 200;
/** Après stop(), délai max pour recevoir le résultat final : au-delà, on coupe le micro et on garde ce qu'on a. */
const STOP_TIMEOUT_MS = 3000;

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
  /** `heard` : ce qui a été entendu avant l'échec, à remettre dans la saisie. */
  onFail: (error: DictationError, heard: string) => void;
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
      case "stopping": {
        SPEECH?.stop();
        // Garde-fou : si le module ne rend jamais la main, on ne laisse pas le micro ouvert.
        const t = setTimeout(() => {
          SPEECH?.abort();
          dispatch({ type: "end" });
        }, STOP_TIMEOUT_MS);
        return () => clearTimeout(t);
      }
      case "done":
        level.value = withTiming(0, { duration: 300 });
        callbacks.current.onPhrase(transcriptOf(state));
        dispatch({ type: "reset" });
        return;
      case "failed":
        level.value = withTiming(0, { duration: 300 });
        SPEECH?.abort();
        if (state.error) callbacks.current.onFail(state.error, transcriptOf(state));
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

  // App passée en arrière-plan pendant l'écoute : on coupe le micro et on rend la main au clavier avec ce qui
  // a été entendu. (« inactive » est ignoré : c'est aussi l'état pendant la demande de permission iOS.)
  useEffect(() => {
    if (!SPEECH) return;
    const sub = AppState.addEventListener("change", (next) => {
      if (next !== "background" || stateRef.current.phase === "idle") return;
      const heard = cancel();
      callbacks.current.onFail("interrupted", heard);
    });
    return () => sub.remove();
  }, [cancel]);

  return { available: SPEECH !== null, state, transcript: transcriptOf(state), level, toggle, cancel };
}
