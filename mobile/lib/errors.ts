// Logique pure : transforme une réponse d'erreur de l'API en avis lisible dans la conversation.

export type Notice = { text: string; action?: { label: string; url: string } };

/** Message montré quand le serveur n'en donne pas d'exploitable (5xx, réseau, réponse vide). */
export const GENERIC_ERROR = "Elio a eu un souci de son côté. Réessaie dans un instant.";

/**
 * Message d'erreur à montrer pour une réponse HTTP. Les 4xx du serveur portent un texte
 * destiné à l'utilisateur ; les 5xx peuvent contenir un détail technique : on ne l'affiche pas.
 */
export function errorMessage(status: number, body: Record<string, unknown>): string {
  if (status === 0) return "Pas de connexion. Vérifie ton réseau et réessaie.";
  if (status >= 500) return GENERIC_ERROR;
  return typeof body.error === "string" && body.error.trim() ? body.error : GENERIC_ERROR;
}

/**
 * Avis à afficher quand un message à Elio échoue.
 * 402 : `{ error, code: "subscription_required", url }` → texte du serveur et bouton vers la page de prix.
 * 429 : limite atteinte, avec le texte du serveur s'il y en a un.
 */
export function chatNotice(status: number, body: Record<string, unknown>, siteUrl: string): Notice {
  const serverText = typeof body.error === "string" && body.error.trim() ? body.error : null;
  if (status === 402 || body.code === "subscription_required") {
    const url = typeof body.url === "string" && /^https?:\/\//.test(body.url) ? body.url : `${siteUrl}/prix`;
    return {
      text: serverText ?? "Ton essai gratuit est terminé. Abonne-toi pour continuer à parler à Elio.",
      action: { label: "Voir les abonnements", url },
    };
  }
  if (status === 429) {
    return { text: serverText ?? "Tu as atteint ta limite de messages pour le moment. Réessaie un peu plus tard." };
  }
  return { text: `Elio n'a pas pu répondre. ${errorMessage(status, body)}` };
}
