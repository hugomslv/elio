// Jetons à usage unique et courte durée pour connecter Google sans cookie de session (app mobile) :
//  - « link » : l'app demande un lien, l'ouvre dans le navigateur système ;
//  - « web » / « app » : le state OAuth, qui permet au retour de Google de retrouver l'utilisateur ;
//  - « ms_link » / « ms_app » : lien et state de la connexion Microsoft (Outlook, ELIO-26).
// Seul le hachage SHA-256 est stocké : une fuite de la table ne permet pas de rejouer un jeton.

import { createHash, randomBytes } from "node:crypto";
import { db, unwrap } from "./db";

export const TOKEN_TTL_MS = 10 * 60_000;

/** Google : link / web / app ; Microsoft (ELIO-26) : ms_link / ms_app (jamais interchangeables avec ceux de Google). */
export type TokenPurpose = "link" | "web" | "app" | "ms_link" | "ms_app";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** 256 bits aléatoires, lisibles dans une URL. */
export function newToken(now: number): { token: string; hash: string; expiresAt: number } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token), expiresAt: now + TOKEN_TTL_MS };
}

export function isExpired(expiresAt: string | number, now: number): boolean {
  return new Date(expiresAt).getTime() <= now;
}

/** Crée un jeton pour l'utilisateur et renvoie sa valeur en clair (jamais stockée). */
export async function issueToken(userId: string, purpose: TokenPurpose, now = Date.now()): Promise<{ token: string; expiresAt: number }> {
  // Ménage au passage : les jetons expirés ne servent plus à rien.
  unwrap(await db().from("google_link_tokens").delete().lt("expires_at", new Date(now).toISOString()).select("token_hash"));
  const { token, hash, expiresAt } = newToken(now);
  unwrap(
    await db()
      .from("google_link_tokens")
      .insert({ token_hash: hash, owner: userId, purpose, expires_at: new Date(expiresAt).toISOString() })
      .select(),
  );
  return { token, expiresAt };
}

/**
 * Lit un jeton sans le consommer (page de confirmation) : l'utilisateur à qui il appartient, ou null
 * s'il est inconnu, expiré ou d'un autre usage. Seul consumeToken le rend inutilisable.
 */
export async function peekToken(token: string, purposes: TokenPurpose[], now = Date.now()): Promise<{ userId: string } | null> {
  const rows = unwrap<{ owner: string; expires_at: string }[]>(
    await db()
      .from("google_link_tokens")
      .select("owner, expires_at")
      .eq("token_hash", hashToken(token))
      .in("purpose", purposes),
  );
  const row = rows[0];
  return row && !isExpired(row.expires_at, now) ? { userId: row.owner } : null;
}

/**
 * Consomme un jeton : il est supprimé dans la même requête, donc utilisable une seule fois.
 * Renvoie l'utilisateur et l'usage du jeton, ou null s'il est inconnu, déjà utilisé, expiré ou d'un autre usage.
 */
export async function consumeToken(
  token: string,
  purposes: TokenPurpose[],
  now = Date.now(),
): Promise<{ userId: string; purpose: TokenPurpose } | null> {
  const rows = unwrap<{ owner: string; purpose: TokenPurpose; expires_at: string }[]>(
    await db()
      .from("google_link_tokens")
      .delete()
      .eq("token_hash", hashToken(token))
      .in("purpose", purposes)
      .select("owner, purpose, expires_at"),
  );
  const row = rows[0];
  if (!row || isExpired(row.expires_at, now)) return null;
  return { userId: row.owner, purpose: row.purpose };
}
