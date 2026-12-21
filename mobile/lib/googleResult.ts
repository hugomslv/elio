// Logique pure : lit le retour de la connexion Google (elio://google-connected?status=...).

export const GOOGLE_RETURN_URL = "elio://google-connected";

export type GoogleOutcome = "connected" | "cancelled" | "expired" | "error";

/** Résultat de WebBrowser.openAuthSessionAsync réduit à ce qui nous sert. */
export type AuthSessionResult = { type: string; url?: string };

/** Traduit le résultat de la session d'authentification en issue lisible. */
export function googleOutcome(result: AuthSessionResult): GoogleOutcome {
  if (result.type !== "success" || !result.url) return "cancelled";
  const match = /[?&]status=([a-z]+)/.exec(result.url);
  const status = match?.[1];
  if (!status || status === "connected") return "connected";
  if (status === "cancelled" || status === "expired") return status;
  return "error";
}

/** Phrase à montrer après la tentative, ou null si tout s'est bien passé. */
export function googleOutcomeMessage(outcome: GoogleOutcome): string | null {
  switch (outcome) {
    case "connected":
      return null;
    case "cancelled":
      return "Connexion à Google annulée. Tu peux réessayer quand tu veux.";
    case "expired":
      return "Le lien de connexion a expiré. Relance la connexion.";
    case "error":
      return "Google n'a pas confirmé la connexion. Réessaie dans un instant.";
  }
}
