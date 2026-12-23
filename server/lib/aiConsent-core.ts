// Accord pour l'IA donné sur le tableau de bord web (ELIO-32). Logique pure, testée dans tests/aiConsent-web.test.ts.
// L'app garde son accord sur le téléphone (mobile/lib/aiConsentLogic.ts) ; le site, lui, le garde dans profiles.settings,
// pour que le serveur puisse refuser un envoi sans accord. Pas de migration : settings est déjà un champ JSON.

/**
 * Même version que l'app (mobile/lib/aiConsentLogic.ts, vérifié par un test) : si ce qui part à l'IA change,
 * les deux montent ensemble et l'accord est redemandé partout.
 */
export const AI_CONSENT_VERSION = 2;

/** Clé dans profiles.settings. PATCH /api/profile la refuse (SettingsPatch est strict) : seules les routes de l'accord l'écrivent. */
export const WEB_CONSENT_KEY = "webAiConsent";

export type WebConsent = { version: number; at: string };

/** L'accord enregistré, s'il vaut pour la version actuelle ; sinon null (jamais donné, retiré, ou ancienne version). */
export function webConsent(settings: Record<string, unknown> | null | undefined): WebConsent | null {
  const raw = settings?.[WEB_CONSENT_KEY];
  if (!raw || typeof raw !== "object") return null;
  const { version, at } = raw as Partial<WebConsent>;
  return version === AI_CONSENT_VERSION && typeof at === "string" ? { version, at } : null;
}

/** Ce qu'on fusionne dans settings : l'accord daté, ou null pour le retirer. */
export function consentPatch(given: boolean, now = Date.now()): Record<string, WebConsent | null> {
  return { [WEB_CONSENT_KEY]: given ? { version: AI_CONSENT_VERSION, at: new Date(now).toISOString() } : null };
}
