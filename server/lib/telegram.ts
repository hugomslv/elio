// Bot Telegram : appels à la Bot API (fetch, sans dépendance) et liaison des chats aux comptes en base.
// Toute requête sur un compte filtre sur owner ; le chat_id ne sert qu'à retrouver le compte d'un message reçu.

import { db, unwrap } from "./db";
import { isExpired, newToken, hashToken } from "./googleLink";
import { notificationText, splitMessage, startLink } from "./telegram-core";

const API_TIMEOUT_MS = 10_000;

/** Erreur renvoyée par la Bot API (ex. 403 : l'utilisateur a bloqué le bot). */
export class TelegramError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(`Telegram ${code} : ${message}`);
  }
}

function botToken(): string {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN doit être défini");
  return token;
}

/** Appelle une méthode de la Bot API et renvoie son résultat. */
export async function tgCall<T = unknown>(method: string, payload: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${botToken()}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(API_TIMEOUT_MS),
  });
  const json = (await res.json().catch(() => null)) as { ok?: boolean; result?: T; error_code?: number; description?: string } | null;
  if (!json?.ok) throw new TelegramError(json?.error_code ?? res.status, json?.description ?? "réponse illisible");
  return json.result as T;
}

/** Envoie un texte, découpé si besoin (4096 caractères max. par message). */
export async function sendText(chatId: number, text: string, html = false): Promise<void> {
  for (const part of splitMessage(text)) {
    await tgCall("sendMessage", { chat_id: chatId, text: part, ...(html ? { parse_mode: "HTML" } : {}), link_preview_options: { is_disabled: true } });
  }
}

/** « Elio écrit… » pendant que Claude réfléchit. Purement cosmétique : un échec est ignoré. */
export async function sendTyping(chatId: number): Promise<void> {
  await tgCall("sendChatAction", { chat_id: chatId, action: "typing" }).catch(() => undefined);
}

let cachedUsername: string | null = null;

/** Nom du bot (@...), lu une fois via getMe. */
export async function botUsername(): Promise<string> {
  cachedUsername ??= (await tgCall<{ username: string }>("getMe")).username;
  return cachedUsername;
}

// --- Liaison d'un chat à un compte ---

/** Lien t.me à usage unique (10 min) qui relie le chat Telegram au compte. Seul le hachage du jeton est stocké. */
export async function issueLinkUrl(userId: string, now = Date.now()): Promise<{ url: string; expiresAt: number }> {
  unwrap(await db().from("telegram_link_tokens").delete().lt("expires_at", new Date(now).toISOString()).select("token_hash"));
  const { token, hash, expiresAt } = newToken(now);
  unwrap(
    await db()
      .from("telegram_link_tokens")
      .insert({ token_hash: hash, owner: userId, expires_at: new Date(expiresAt).toISOString() })
      .select(),
  );
  return { url: startLink(await botUsername(), token), expiresAt };
}

/** Consomme un jeton de liaison (supprimé dans la même requête) : le compte, ou null s'il est inconnu, déjà utilisé ou expiré. */
export async function consumeLinkToken(token: string, now = Date.now()): Promise<string | null> {
  const rows = unwrap<{ owner: string; expires_at: string }[]>(
    await db().from("telegram_link_tokens").delete().eq("token_hash", hashToken(token)).select("owner, expires_at"),
  );
  const row = rows[0];
  return row && !isExpired(row.expires_at, now) ? row.owner : null;
}

/** Relie un chat libre au compte. Un compte n'a qu'un chat : l'ancien est délié. (Un chat relié à un autre compte est refusé avant, dans le webhook.) */
export async function linkChat(userId: string, chatId: number, username: string | null): Promise<void> {
  unwrap(await db().from("telegram_links").delete().eq("owner", userId).select("chat_id"));
  unwrap(
    await db()
      .from("telegram_links")
      .upsert({ chat_id: chatId, owner: userId, username, notify: false, linked_at: new Date().toISOString() }, { onConflict: "chat_id" })
      .select(),
  );
}

/** Le compte relié à ce chat, ou null. */
export async function ownerOfChat(chatId: number): Promise<string | null> {
  const rows = unwrap<{ owner: string }[]>(await db().from("telegram_links").select("owner").eq("chat_id", chatId));
  return rows[0]?.owner ?? null;
}

/** /stop : délie le chat. Renvoie true s'il était relié. */
export async function unlinkChat(chatId: number): Promise<boolean> {
  return unwrap<unknown[]>(await db().from("telegram_links").delete().eq("chat_id", chatId).select("chat_id")).length > 0;
}

/** Bot en service : le jeton pour écrire, le secret pour recevoir (sans lui, le webhook refuse tout). */
export const telegramAvailable = (env: Record<string, string | undefined> = process.env) => !!env.TELEGRAM_BOT_TOKEN && !!env.TELEGRAM_WEBHOOK_SECRET;

/** `available` : le serveur a un bot ; sinon l'app ne parle pas de Telegram (sauf chat déjà relié, à délier). */
export type TelegramStatus = { linked: boolean; username: string | null; notify: boolean; available: boolean };

export async function telegramStatus(userId: string): Promise<TelegramStatus> {
  const rows = unwrap<{ username: string | null; notify: boolean }[]>(
    await db().from("telegram_links").select("username, notify").eq("owner", userId),
  );
  const row = rows[0];
  return { linked: !!row, username: row?.username ?? null, notify: row?.notify ?? false, available: telegramAvailable() };
}

/** Délie depuis l'app. Renvoie le chat qui était relié (pour l'en avertir), ou null. */
export async function unlinkOwner(userId: string): Promise<number | null> {
  const rows = unwrap<{ chat_id: number }[]>(await db().from("telegram_links").delete().eq("owner", userId).select("chat_id"));
  return rows[0]?.chat_id ?? null;
}

export async function setNotify(userId: string, notify: boolean): Promise<boolean> {
  const rows = unwrap<unknown[]>(await db().from("telegram_links").update({ notify }).eq("owner", userId).select("chat_id"));
  return rows.length > 0;
}

// --- Idempotence ---

/** Note la mise à jour comme reçue. false si elle l'était déjà (Telegram réessaie). */
export async function firstDelivery(updateId: number): Promise<boolean> {
  const rows = unwrap<unknown[]>(
    await db().from("telegram_updates").upsert({ update_id: updateId }, { onConflict: "update_id", ignoreDuplicates: true }).select("update_id"),
  );
  return rows.length > 0;
}

/** Telegram ne réessaie que pendant environ un jour : au-delà, les identifiants reçus ne servent plus. */
export async function pruneUpdates(now = Date.now()): Promise<void> {
  const { error } = await db().from("telegram_updates").delete().lt("received_at", new Date(now - 2 * 86_400_000).toISOString());
  if (error) console.error("telegram: ménage des mises à jour impossible", error.message);
}

// --- Notifications ---

/** Envoie une notification sur Telegram si l'utilisateur l'a activé. Un bot bloqué délie le chat. */
export async function notifyTelegram(userId: string, title: string, body: string): Promise<number> {
  const rows = unwrap<{ chat_id: number }[]>(
    await db().from("telegram_links").select("chat_id").eq("owner", userId).eq("notify", true),
  );
  const chatId = rows[0]?.chat_id;
  if (chatId === undefined) return 0;
  try {
    const { text, html } = notificationText(title, body);
    await sendText(chatId, text, html);
    return 1;
  } catch (err) {
    // 403 : l'utilisateur a bloqué le bot ou supprimé la conversation. Inutile de réessayer chaque jour.
    if (err instanceof TelegramError && err.code === 403) {
      await db().from("telegram_links").delete().eq("owner", userId).eq("chat_id", chatId);
      return 0;
    }
    throw err;
  }
}
