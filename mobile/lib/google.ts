// Connexion à Google Agenda depuis l'app : le serveur donne un lien à usage unique,
// ouvert dans une session d'authentification qui se referme sur elio://google-connected.

import * as WebBrowser from "expo-web-browser";
import { useCallback, useState } from "react";
import { Alert } from "react-native";
import { api, ApiError } from "./api";
import { API_URL } from "./env";
import { GOOGLE_RETURN_URL, googleOutcome, googleOutcomeMessage, type GoogleOutcome } from "./googleResult";

export async function connectGoogle(): Promise<GoogleOutcome> {
  let url: string;
  try {
    url = (await api.googleLink()).url;
  } catch (err) {
    // Serveur sans la route /api/google/link : ancien flux, via la session du site.
    if (err instanceof ApiError && err.status === 404) {
      await WebBrowser.openBrowserAsync(`${API_URL}/api/google/auth`);
      return "connected"; // l'issue réelle se lit au rechargement de la journée
    }
    throw err;
  }
  return googleOutcome(await WebBrowser.openAuthSessionAsync(url, GOOGLE_RETURN_URL));
}

/** Bouton « Connecter Google » : état d'attente, message si ça n'aboutit pas, puis rechargement. */
export function useGoogleConnect(onDone: () => void): { connect: () => Promise<void>; busy: boolean } {
  const [busy, setBusy] = useState(false);
  const connect = useCallback(async () => {
    setBusy(true);
    try {
      const message = googleOutcomeMessage(await connectGoogle());
      if (message) Alert.alert("Google Agenda", message);
    } catch (err) {
      Alert.alert("Google Agenda", err instanceof ApiError ? err.message : "La connexion n'a pas pu démarrer. Réessaie.");
    } finally {
      setBusy(false);
      onDone();
    }
  }, [onDone]);
  return { connect, busy };
}
