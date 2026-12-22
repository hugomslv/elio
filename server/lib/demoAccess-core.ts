// Compte de démonstration pour l'examinateur d'Apple (règle 2.1a), partie pure : réglages et comparaisons.
// Les imports restent relatifs ou natifs : scripts/seed-demo.ts et lib/envCheck.ts se lancent seuls avec node.

import { createHash, timingSafeEqual } from "node:crypto";

/** Marque posée par scripts/seed-demo.ts dans `app_metadata`, que seul le serveur peut écrire. Sans elle, le compte ne s'ouvre pas. */
export const DEMO_FLAG = "elio_demo";

/** Essais par jour, réussis ou non, pour tout le monde. Avec un code à 8 chiffres : 1 chance sur 5 millions par jour de le deviner. */
export const DEMO_ATTEMPTS_PER_DAY = 20;

/** Longueur des codes de connexion d'Elio : l'écran de l'app a 8 cases (CODE_LENGTH dans mobile/app/login.tsx). */
const CODE = /^\d{8}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type DemoConfig = { email: string; code: string };
type Env = Record<string, string | undefined>;

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export const demoEmailProblem = (email: string): string | null => (EMAIL.test(email) ? null : "n'est pas une adresse e-mail");

/** Ce qui cloche dans le code choisi, ou null. Ne cite jamais le code. */
export function demoCodeProblem(code: string): string | null {
  if (!CODE.test(code)) return "doit faire exactement 8 chiffres";
  const digits = [...code].map(Number);
  const steps = new Set(digits.slice(1).map((d, i) => (d - digits[i] + 10) % 10));
  if (new Set(digits).size < 4 || steps.size === 1 || code.slice(0, 4) === code.slice(4)) return "est trop facile à deviner : tire-le au hasard";
  return null;
}

/** Les deux variables, ou null : une absente, vide ou mal formée laisse la porte fermée. */
export function demoConfig(env: Env): DemoConfig | null {
  const email = normalizeEmail(env.DEMO_ACCOUNT_EMAIL ?? "");
  const code = env.DEMO_ACCOUNT_CODE?.trim() ?? "";
  return demoEmailProblem(email) || demoCodeProblem(code) ? null : { email, code };
}

/** Égalité en temps constant : hachées d'abord, donc sans révéler la longueur (comme cronSecret.ts). */
export function sameSecret(a: string, b: string): boolean {
  const digest = (v: string) => createHash("sha256").update(v, "utf8").digest();
  return timingSafeEqual(digest(a), digest(b));
}
