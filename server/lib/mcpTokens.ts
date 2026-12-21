// Jetons personnels pour brancher une IA sur le serveur MCP d'Elio (lecture seule, ELIO-29).
// La valeur n'est montrée qu'une fois, à la création ; seul son hachage SHA-256 est stocké (comme googleLink.ts).
// Un jeton n'ouvre que /api/mcp : les autres routes attendent une session Supabase.

import { randomBytes } from "node:crypto";
import { db, unwrap } from "./db";
import { hashToken } from "./googleLink";

/** Préfixe reconnaissable (et facile à repérer s'il fuit dans un dépôt de code). */
export const MCP_TOKEN_PREFIX = "elio_mcp_";
export const MAX_MCP_TOKENS = 5;
/** On n'écrit pas « dernière utilisation » à chaque appel : une fois par heure suffit. */
const LAST_USED_STEP_MS = 60 * 60_000;

/**
 * Durée de vie d'un jeton. Un jeton passé en `?token=` peut se retrouver dans les journaux d'accès (Vercel, proxy) :
 * il expire de lui-même, et l'utilisateur en recrée un en deux clics.
 */
export const MCP_TOKEN_TTL_DAYS = 90;

export type McpTokenView = { id: string; name: string; createdAt: string; lastUsedAt: string | null; expiresAt: string };

type Row = { id: string; name: string; created_at: string; last_used_at: string | null; expires_at: string };
const FIELDS = "id, name, created_at, last_used_at, expires_at";
const view = (r: Row): McpTokenView => ({ id: r.id, name: r.name, createdAt: r.created_at, lastUsedAt: r.last_used_at, expiresAt: r.expires_at });

/** 256 bits aléatoires derrière le préfixe. */
export function newMcpToken(): { token: string; hash: string } {
  const token = `${MCP_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  return { token, hash: hashToken(token) };
}

const looksLikeToken = (t: string | null | undefined): t is string =>
  !!t && t.startsWith(MCP_TOKEN_PREFIX) && /^[A-Za-z0-9_-]{40,}$/.test(t.slice(MCP_TOKEN_PREFIX.length));

/**
 * Le jeton d'une requête MCP : « Authorization: Bearer elio_mcp_… » d'abord ; sinon `?token=` dans l'URL, pour les
 * connecteurs qui ne savent pas envoyer d'en-tête (connecteur personnalisé de claude.ai). null s'il n'a pas la forme d'un jeton Elio.
 */
export function mcpTokenFrom(req: Request): string | null {
  const header = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)\s*$/i)?.[1];
  if (header) return looksLikeToken(header) ? header : null;
  const query = new URL(req.url).searchParams.get("token");
  return looksLikeToken(query) ? query : null;
}

/** Nom affiché : « Claude » par défaut, 40 caractères au plus. */
export function tokenName(raw: unknown): string {
  const name = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  return [...(name || "Claude")].slice(0, 40).join("");
}

/** Jetons encore valides de l'utilisateur ; les jetons expirés sont supprimés au passage. */
export async function listMcpTokens(userId: string, now = Date.now()): Promise<McpTokenView[]> {
  const nowIso = new Date(now).toISOString();
  unwrap(await db().from("mcp_tokens").delete().eq("owner", userId).lte("expires_at", nowIso).select("id"));
  const rows = unwrap<Row[]>(await db().from("mcp_tokens").select(FIELDS).eq("owner", userId).order("created_at"));
  return rows.map(view);
}

export class TooManyTokens extends Error {}

/** Crée un jeton et renvoie sa valeur en clair, une seule fois. */
export async function createMcpToken(userId: string, name: string, now = Date.now()): Promise<McpTokenView & { token: string }> {
  const existing = await listMcpTokens(userId, now);
  if (existing.length >= MAX_MCP_TOKENS) throw new TooManyTokens(`${MAX_MCP_TOKENS} jetons au plus : révoque d'abord un jeton qui ne sert plus.`);
  const { token, hash } = newMcpToken();
  const row = unwrap<Row>(
    await db()
      .from("mcp_tokens")
      .insert({ owner: userId, name, token_hash: hash, expires_at: new Date(now + MCP_TOKEN_TTL_DAYS * 86_400_000).toISOString() })
      .select(FIELDS)
      .single(),
  );
  return { ...view(row), token };
}

/** Révoque un jeton de l'utilisateur ; false s'il n'existe pas (ou n'est pas à lui). */
export async function revokeMcpToken(userId: string, id: string): Promise<boolean> {
  const deleted = unwrap<{ id: string }[]>(await db().from("mcp_tokens").delete().eq("id", id).eq("owner", userId).select("id"));
  return deleted.length > 0;
}

/** L'utilisateur à qui appartient le jeton, ou null s'il est inconnu, révoqué ou expiré. */
export async function verifyMcpToken(token: string, now = Date.now()): Promise<{ userId: string; tokenId: string } | null> {
  // Recherche par hachage (index unique) : pas de comparaison de la valeur en clair, donc pas de fuite par le temps de réponse.
  const row = unwrap<{ id: string; owner: string; last_used_at: string | null; expires_at: string } | null>(
    await db().from("mcp_tokens").select("id, owner, last_used_at, expires_at").eq("token_hash", hashToken(token)).maybeSingle(),
  );
  if (!row || Date.parse(row.expires_at) <= now) return null;
  if (!row.last_used_at || now - Date.parse(row.last_used_at) > LAST_USED_STEP_MS) {
    // Simple information pour l'utilisateur : un échec ici ne doit pas bloquer la lecture.
    await db().from("mcp_tokens").update({ last_used_at: new Date(now).toISOString() }).eq("id", row.id).eq("owner", row.owner);
  }
  return { userId: row.owner, tokenId: row.id };
}
