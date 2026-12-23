// Logique pure de l'accord pour l'IA : clé de stockage et retrait. Testée dans tests/aiConsent.test.ts.

/**
 * À augmenter si ce qui est envoyé à l'IA, ou à qui, change : l'accord est alors redemandé.
 * À faire avant d'allumer GMAIL_ENABLED sur le serveur : tant qu'il est éteint, consent.tsx ne parle pas des mails.
 */
export const AI_CONSENT_VERSION = 2;

/** Un accord par compte : une autre personne qui se connecte sur ce téléphone donne le sien. */
export const aiConsentKey = (userId: string) => `elio.aiConsent.v${AI_CONSENT_VERSION}.${userId}`;

export type WithdrawDeps = {
  /** Toujours appelé, sans effet si Gmail n'est pas relié : éteint sur le serveur, il se dit non relié mais reprendrait une fois rallumé. */
  disconnectGmail: () => Promise<unknown>;
  telegramLinked: () => Promise<boolean>;
  unlinkTelegram: () => Promise<unknown>;
  forget: () => Promise<unknown>;
};

/**
 * Retrait de l'accord. Gmail et Telegram font appel à l'IA depuis le serveur, sans passer par l'app : on les coupe
 * d'abord. Si l'un des deux échoue, l'erreur remonte et l'accord reste affiché comme donné, pour ne pas faire croire
 * que tout est arrêté.
 */
export async function withdrawConsent(deps: WithdrawDeps): Promise<void> {
  await deps.disconnectGmail();
  if (await deps.telegramLinked()) await deps.unlinkTelegram();
  await deps.forget();
}
