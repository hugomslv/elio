// Niveau de la voix pendant que tu parles à Elio, pour faire danser la mascotte et son halo.
// Le micro est lu avec expo-audio (enregistrement avec « metering » dans le cache de l'app, jamais envoyé).
// La transcription reste celle du clavier iOS : si la dictée du clavier prend le micro, si l'accès est
// refusé ou si le micro ne donne rien, on simule un niveau doux qui s'anime quand le texte arrive.
// Le niveau vit dans une valeur partagée Reanimated : aucun rendu React à chaque mesure.

import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from "expo-audio";
import { useEffect, useRef } from "react";
import { cancelAnimation, useSharedValue, withRepeat, withSequence, withTiming, type SharedValue } from "react-native-reanimated";
import { meteringToLevel } from "./mascot";

const OPTIONS = { ...RecordingPresets.LOW_QUALITY, isMeteringEnabled: true };
/** Fréquence de lecture du micro. */
const POLL_MS = 70;

/** Respiration douce, quand le micro ne donne rien. */
const breathe = () => withRepeat(withSequence(withTiming(0.2, { duration: 1100 }), withTiming(0.06, { duration: 1100 })), -1);

export function useVoiceLevel(active: boolean, draft: string): SharedValue<number> {
  const level = useSharedValue(0);
  const recorder = useAudioRecorder(OPTIONS);
  /** Le micro donne un vrai niveau en ce moment. */
  const live = useRef(false);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let poll: ReturnType<typeof setInterval> | undefined;
    level.value = breathe();

    (async () => {
      try {
        const permission = await requestRecordingPermissionsAsync();
        if (!permission.granted || cancelled) return;
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, interruptionMode: "mixWithOthers" });
        await recorder.prepareToRecordAsync();
        if (cancelled) return;
        recorder.record();
        poll = setInterval(() => {
          const status = recorder.getStatus();
          const ok = status.isRecording && typeof status.metering === "number";
          if (ok) level.value = meteringToLevel(status.metering);
          else if (live.current) level.value = breathe(); // micro repris par la dictée du clavier
          live.current = ok;
        }, POLL_MS);
      } catch {
        live.current = false; // micro indisponible : on garde la simulation
      }
    })();

    return () => {
      cancelled = true;
      clearInterval(poll);
      live.current = false;
      cancelAnimation(level);
      level.value = withTiming(0, { duration: 300 });
      if (recorder.isRecording) recorder.stop().catch(() => undefined);
      setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
    };
  }, [active, recorder, level]);

  // Sans vrai micro, chaque mot dicté fait sautiller le halo.
  const length = draft.length;
  const previous = useRef(length);
  useEffect(() => {
    const grew = length > previous.current;
    previous.current = length;
    if (!active || live.current || !grew) return;
    level.value = withSequence(withTiming(0.7, { duration: 90 }), withTiming(0.12, { duration: 650 }), breathe());
  }, [active, length, level]);

  return level;
}
