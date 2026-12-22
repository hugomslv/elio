// Accord avant d'envoyer des données à l'IA (Claude, d'Anthropic) : demandé une fois par compte et par appareil.

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as WebBrowser from "expo-web-browser";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Alert } from "react-native";
import { aiConsentKey, withdrawConsent } from "./aiConsentLogic";
import { api } from "./api";
import { SITE_URL } from "./env";

type AiConsentState = {
  /** null : pas encore lu sur l'appareil. */
  given: boolean | null;
  accept: () => void;
  /** Coupe Gmail et Telegram, puis oublie l'accord ; lève une erreur si le serveur n'a pas suivi. */
  withdraw: () => Promise<void>;
};

const AiConsentContext = createContext<AiConsentState | null>(null);

export function AiConsentProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const key = aiConsentKey(userId);
  const [given, setGiven] = useState<boolean | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(key)
      .then((v) => setGiven(v !== null))
      .catch(() => setGiven(false));
  }, [key]);

  const accept = useCallback(() => {
    setGiven(true);
    // Date de l'accord. Si l'écriture échoue, il sera simplement redemandé au prochain lancement.
    AsyncStorage.setItem(key, new Date().toISOString()).catch(() => undefined);
  }, [key]);

  const withdraw = useCallback(async () => {
    await withdrawConsent({
      gmailConnected: async () => (await api.profile()).gmailConnected,
      disconnectGmail: api.gmailDisconnect,
      telegramLinked: async () => (await api.telegram()).linked,
      unlinkTelegram: api.telegramUnlink,
      forget: () => AsyncStorage.removeItem(key),
    });
    setGiven(false);
  }, [key]);

  const value = useMemo(() => ({ given, accept, withdraw }), [given, accept, withdraw]);
  return <AiConsentContext.Provider value={value}>{children}</AiConsentContext.Provider>;
}

export function useAiConsent(): AiConsentState {
  const ctx = useContext(AiConsentContext);
  if (!ctx) throw new Error("useAiConsent doit être utilisé sous <AiConsentProvider>");
  return ctx;
}

/** Page de confidentialité du site, ouverte dans l'app. */
export function openPrivacy() {
  WebBrowser.openBrowserAsync(`${SITE_URL}/mentions-legales#donnees`).catch(() =>
    Alert.alert("Confidentialité", "La page n'a pas pu s'ouvrir. Vérifie ta connexion et réessaie."),
  );
}
