// Comparaison du secret du cron en temps constant (ELIO-17) : testée dans tests/cronSecret.test.ts.

import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Vrai si l'en-tête Authorization vaut exactement « Bearer <secret> ».
 * Les deux valeurs sont hachées (SHA-256) avant timingSafeEqual : mêmes tailles, et la durée
 * de la comparaison ne révèle ni le secret ni sa longueur.
 */
export function cronSecretMatches(header: string | null, secret: string | undefined): boolean {
  if (!secret || header === null) return false;
  const digest = (v: string) => createHash("sha256").update(v, "utf8").digest();
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}
