// Pont vers expo-speech-recognition (ELIO-34) : la vraie dictée de l'écran Parler.
// Le module natif n'existe que dans un build (EAS development, TestFlight, App Store) : dans Expo Go (et sur le web),
// SPEECH vaut null et l'écran Parler garde le micro du clavier iOS.

import Constants, { ExecutionEnvironment } from "expo-constants";
import { Platform } from "react-native";

type SpeechModule = typeof import("expo-speech-recognition").ExpoSpeechRecognitionModule;

function loadSpeech(): SpeechModule | null {
  if (Platform.OS === "web" || Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return null;
  try {
    // Import protégé : un build fait avant l'ajout du module n'a pas le code natif (requireNativeModule lève une erreur).
    return (require("expo-speech-recognition") as typeof import("expo-speech-recognition")).ExpoSpeechRecognitionModule;
  } catch {
    return null;
  }
}

export const SPEECH = loadSpeech();
