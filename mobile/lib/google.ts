// Connexion à Google Agenda depuis l'app : le serveur donne un lien à usage unique,
// ouvert dans une session d'authentification qui se referme sur elio://google-connected.

import * as WebBrowser from "expo-web-browser";
import { useCallback, useEffect, useState } from "react";
import { Alert } from "react-native";
import { api, ApiError } from "./api";
import { gmailAvailable, googleAvailable } from "./calendars";
import { API_URL } from "./env";
import { GOOGLE_RETURN_URL, googleOutcome, googleOutcomeMessage, type GoogleOutcome } from "./googleResult";

export async function connectGoogle(opts: { gmail?: boolean } = {}): Promise<GoogleOutcome> {
  let url: string;
  try {
    url = (await api.googleLink(opts)).url;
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

/**
 * Bouton « Connecter Google » : état d'attente, message si ça n'aboutit pas, puis rechargement.
 * Avec `gmail`, la connexion demande aussi l'accès aux mails (l'agenda déjà relié est gardé).
 */
export function useGoogleConnect(onDone: () => void, opts: { gmail?: boolean } = {}): { connect: () => Promise<void>; busy: boolean } {
  const [busy, setBusy] = useState(false);
  const gmail = !!opts.gmail;
  const connect = useCallback(async () => {
    const title = gmail ? "Gmail" : "Google Agenda";
    setBusy(true);
    try {
      const message = googleOutcomeMessage(await connectGoogle({ gmail }));
      if (message) Alert.alert(title, message);
    } catch (err) {
      Alert.alert(title, err instanceof ApiError ? err.message : "La connexion n'a pas pu démarrer. Réessaie.");
    } finally {
      setBusy(false);
      onDone();
    }
  }, [onDone, gmail]);
  return { connect, busy };
}

type Available = { google: boolean | null; gmail: boolean | null };

// Dernière réponse connue, partagée par tous les écrans : relue à chaque montage, pour que Google réapparaisse
// dès que le serveur a ses clés, et Gmail dès qu'il est en service.
let known: Available = { google: null, gmail: null };

function useAvailable(): Available {
  const [available, setAvailable] = useState(known);
  useEffect(() => {
    let alive = true;
    api.calendars().then(
      (status) => {
        known = { google: googleAvailable(status), gmail: gmailAvailable(status) };
        if (alive) setAvailable(known);
      },
      () => {
        // Serveur sans /api/calendars (404) : ancien comportement, Google proposé. Gmail reste caché.
        if (known.google === null) known = { google: true, gmail: false };
        if (alive) setAvailable(known);
      },
    );
    return () => {
      alive = false;
    };
  }, []);
  return available;
}

/**
 * Google peut-il être proposé ? Faux quand le serveur n'a pas les clés (GET /api/calendars, `available.google`) ;
 * `null` tant que la première réponse n'est pas là. Sans réseau, on garde la dernière réponse connue.
 */
export const useGoogleAvailable = (): boolean | null => useAvailable().google;

/** Gmail est-il en service (`available.gmail`) ? `null` tant qu'on ne sait pas : ne rien en montrer. */
export const useGmailAvailable = (): boolean | null => useAvailable().gmail;
