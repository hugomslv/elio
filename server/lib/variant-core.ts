// Choix de la version de la page d'accueil (test A/B), sans rien stocker chez le visiteur.
// Pur : la lecture de la requête est dans lib/variant.ts.

import { createHmac } from "node:crypto";
import type { Landing, Variant } from "./landing-types";

export const isVariant = (v: unknown): v is Variant => v === "a" || v === "b";

/**
 * Robots d'indexation, robots IA et aperçus de liens : toujours la version A.
 * « Cubot » est une marque de téléphones, pas un robot.
 */
const BOT = /(?<!cu)bot\b|bot[/_-]|crawl|spider|slurp|facebookexternalhit|whatsapp\/|embedly|preview|lighthouse|headless|-user\/|google-inspectiontool|python-|curl\/|wget\//i;

export const isBot = (userAgent: string | null | undefined): boolean => !userAgent || BOT.test(userAgent);

/**
 * Empreinte quotidienne salée (HMAC de date + IP + navigateur) réduite à un seul bit.
 * Rien n'est écrit nulle part ; la date change l'empreinte chaque jour (UTC).
 */
export function dailyVariant(ip: string, userAgent: string, salt: string, now: number): Variant {
  const day = new Date(now).toISOString().slice(0, 10);
  const digest = createHmac("sha256", salt).update(`${day}\n${ip}\n${userAgent}`).digest();
  return digest[0] & 1 ? "b" : "a";
}

export type LandingInput = {
  /** Valeur de ?v= */
  forced: string | string[] | undefined;
  cookie: string | undefined;
  ip: string | null;
  userAgent: string | null;
  /** LANDING_EXPERIMENT=1 */
  enabled: boolean;
  salt: string | undefined;
  now: number;
};

export function chooseLanding(i: LandingInput): Landing {
  if (isBot(i.userAgent)) return { variant: "a", experiment: false, preview: false };
  const forced = Array.isArray(i.forced) ? i.forced[0] : i.forced;
  if (isVariant(forced)) return { variant: forced, experiment: false, preview: true };
  // Sans sel ni IP, le tirage ne serait ni anonyme ni équilibré : on montre A, hors expérience.
  if (!i.enabled || !i.salt || !i.ip) return { variant: "a", experiment: false, preview: false };
  const variant = isVariant(i.cookie) ? i.cookie : dailyVariant(i.ip, i.userAgent!, i.salt, i.now);
  return { variant, experiment: true, preview: false };
}
