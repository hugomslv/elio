// Messages d'erreur de la connexion par code (Supabase Auth), sans module React Native.
// Avant, toute erreur disait « Réessaie dans un instant », ce qui poussait à réessayer pour rien
// quand le serveur d'e-mails refusait l'envoi.

/** Ce qu'on lit d'une AuthError de supabase-js : `status` HTTP (0 ou absent hors ligne), `code` et `name`. */
export type AuthErrorLike = { status?: number; code?: string; name?: string; message?: string };

export type SendCodeFailure = "network" | "rate_limit" | "refused" | "invalid_email" | "closed" | "unknown";

export function sendCodeFailure(err: AuthErrorLike): SendCodeFailure {
  const code = err.code ?? "";
  // auth-js nomme aussi AuthRetryableFetchError des réponses 5xx du serveur : seul un statut absent ou nul dit « hors ligne ».
  if (err.status === 0 || (err.name === "AuthRetryableFetchError" && !err.status)) return "network";
  if (err.status === 429 || code.startsWith("over_")) return "rate_limit";
  if (code === "signup_disabled" || code === "email_provider_disabled") return "closed";
  if (code === "email_address_invalid" || code === "email_address_not_authorized" || code === "validation_failed") {
    return "invalid_email";
  }
  if (err.status === 500 || code === "unexpected_failure") return "refused";
  // 502, 503, 504… : serveur débordé ou trop lent, réessayer a un sens.
  return "unknown";
}

const MESSAGES: Record<SendCodeFailure, string> = {
  network: "Pas de connexion internet. Vérifie ton réseau, puis réessaie.",
  rate_limit: "Trop de codes demandés d'un coup. Attends quelques minutes avant d'en redemander un.",
  refused:
    "Le serveur d'e-mails a refusé d'envoyer le code. Ça ne vient pas de toi et réessayer n'y changera rien pour l'instant : on règle ça de notre côté.",
  invalid_email: "Cette adresse e-mail n'est pas acceptée. Vérifie-la ou essaie une autre adresse.",
  closed: "Les inscriptions sont fermées pour l'instant.",
  unknown: "Impossible d'envoyer le code. Réessaie dans un instant.",
};

export function sendCodeMessage(err: AuthErrorLike): string {
  return MESSAGES[sendCodeFailure(err)];
}
