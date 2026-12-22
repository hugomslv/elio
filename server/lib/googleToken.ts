// Refresh token Google (Agenda + Gmail) chiffré au repos (ELIO-40), avec le chiffrement des agendas
// (AES-256-GCM, CALENDAR_SECRET_KEY, voir calendars/secret.ts). Le jeton ne sort de ce module que vers Google.
//
// Format en base : « gtok:v1.<iv>.<tag>.<texte chiffré> ». Un jeton Google en clair (« 1//0g… ») n'a jamais
// ce préfixe : c'est un ancien enregistrement, utilisé tel quel puis réécrit chiffré (migration paresseuse).

import { open, parseKey, seal } from "./calendars/secret";
import { db, unwrap, type Profile } from "./db";
import type { GoogleAccount } from "./gcal";

export const GOOGLE_TOKEN_PREFIX = "gtok:";

/**
 * - none : Google n'est pas relié ;
 * - ok : jeton utilisable ; `legacy` = encore en clair en base, à réécrire chiffré ;
 * - reconnect : jeton chiffré illisible (clé absente, changée, donnée abîmée) : l'utilisateur doit reconnecter Google.
 */
export type GoogleTokenState =
  | { status: "none" }
  | { status: "ok"; token: string; legacy: boolean }
  | { status: "reconnect"; reason: "key_missing" | "unreadable" };

/** Clé de chiffrement lue dans l'environnement, ou null. */
export const googleTokenKey = (): Buffer | null => parseKey(process.env.CALENDAR_SECRET_KEY);

export const isSealedGoogleToken = (stored: string) => stored.startsWith(GOOGLE_TOKEN_PREFIX);

/** Chiffre un refresh token pour la base. Sans clé valable, lève une erreur : on ne stocke jamais en clair. */
export function sealGoogleToken(plain: string, key: Buffer | null = googleTokenKey()): string {
  if (!key) throw new Error("CALENDAR_SECRET_KEY manque : impossible d'enregistrer l'accès Google chiffré.");
  return GOOGLE_TOKEN_PREFIX + seal(plain, key);
}

/** Lit la colonne profiles.google_refresh_token. Pur : la clé est passée en paramètre. */
export function readGoogleToken(stored: string | null, key: Buffer | null = googleTokenKey()): GoogleTokenState {
  if (!stored) return { status: "none" };
  if (!isSealedGoogleToken(stored)) return { status: "ok", token: stored, legacy: true };
  if (!key) return { status: "reconnect", reason: "key_missing" };
  try {
    return { status: "ok", token: open(stored.slice(GOOGLE_TOKEN_PREFIX.length), key), legacy: false };
  } catch {
    return { status: "reconnect", reason: "unreadable" };
  }
}

/** Ce que l'app affiche : relié, à reconnecter (« Reconnecte Google ») ou pas relié. */
export type GoogleStatus = "connected" | "reconnect" | "disconnected";

export function googleStatus(stored: string | null, key: Buffer | null = googleTokenKey()): GoogleStatus {
  const state = readGoogleToken(stored, key);
  return state.status === "ok" ? "connected" : state.status === "reconnect" ? "reconnect" : "disconnected";
}

/**
 * Accès Google d'un profil, ou null (pas relié, ou à reconnecter). Un ancien jeton en clair est réécrit chiffré
 * dès que la clé est là ; la réécriture ne touche la ligne que si elle porte encore ce même jeton (pas d'écrasement
 * d'une reconnexion faite entre-temps) et un échec n'empêche pas d'utiliser Google.
 */
export async function googleAccountOf(p: Profile, key: Buffer | null = googleTokenKey()): Promise<GoogleAccount | null> {
  const state = readGoogleToken(p.google_refresh_token, key);
  if (state.status === "reconnect") {
    console.warn("google token unusable", p.user_id, state.reason);
    return null;
  }
  if (state.status === "none") return null;
  if (state.legacy && key) {
    try {
      unwrap(
        await db()
          .from("profiles")
          .update({ google_refresh_token: sealGoogleToken(state.token, key) })
          .eq("user_id", p.user_id)
          .eq("google_refresh_token", state.token)
          .select("user_id"),
      );
    } catch (err) {
      console.error("google token upgrade failed", p.user_id, (err as Error).message);
    }
  }
  return { refreshToken: state.token, calendarId: p.google_calendar_id };
}
