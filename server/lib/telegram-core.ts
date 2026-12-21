// Logique pure du bot Telegram : vérification du secret, lecture des mises à jour, mise en forme.
// Les appels réseau et la base sont dans telegram.ts.

import { createHash, timingSafeEqual } from "node:crypto";

/** En-tête que Telegram ajoute à chaque appel du webhook (paramètre secret_token de setWebhook). */
export const SECRET_HEADER = "x-telegram-bot-api-secret-token";

/** Longueur maximale d'un message Telegram (sendMessage). */
export const MAX_MESSAGE_LENGTH = 4096;

/** Compare le secret reçu à celui attendu en temps constant. Sans secret configuré, tout est refusé. */
export function secretMatches(received: string | null, expected: string | undefined): boolean {
  if (!expected || !received) return false;
  // Hacher d'abord : timingSafeEqual exige deux tampons de même longueur.
  const a = createHash("sha256").update(received).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

// --- Types reçus de Telegram (seulement les champs utilisés) ---

export type TgUser = { id: number; is_bot?: boolean; first_name: string; last_name?: string; username?: string };
export type TgChat = { id: number; type: "private" | "group" | "supergroup" | "channel"; title?: string; username?: string; first_name?: string; last_name?: string };

/** Origine d'un message transféré (Bot API 7.0+ : forward_origin remplace forward_from). */
export type TgMessageOrigin =
  | { type: "user"; date: number; sender_user: TgUser }
  | { type: "hidden_user"; date: number; sender_user_name: string }
  | { type: "chat"; date: number; sender_chat: TgChat; author_signature?: string }
  | { type: "channel"; date: number; chat: TgChat; message_id: number; author_signature?: string };

export type TgMessage = {
  message_id: number;
  chat: TgChat;
  from?: TgUser;
  text?: string;
  caption?: string;
  forward_origin?: TgMessageOrigin;
  voice?: unknown;
  audio?: unknown;
  video_note?: unknown;
};

export type TgUpdate = { update_id: number; message?: TgMessage };

/** Ce qu'Elio doit faire d'une mise à jour. */
export type Incoming =
  | { kind: "start"; chatId: number; token: string | null; username: string | null }
  | { kind: "stop"; chatId: number }
  | { kind: "text"; chatId: number; text: string }
  | { kind: "voice"; chatId: number }
  | { kind: "unsupported"; chatId: number }
  | { kind: "ignore" };

/** Lit le corps du webhook : null s'il ne ressemble pas à une mise à jour Telegram. */
export function parseUpdate(body: unknown): TgUpdate | null {
  if (!body || typeof body !== "object") return null;
  const id = (body as { update_id?: unknown }).update_id;
  return Number.isSafeInteger(id) ? (body as TgUpdate) : null;
}

/** Nom lisible de l'auteur d'origine d'un message transféré. */
export function originName(origin: TgMessageOrigin): string {
  const chatName = (c: TgChat) => c.title || [c.first_name, c.last_name].filter(Boolean).join(" ") || c.username || "une conversation";
  switch (origin.type) {
    case "user":
      return [origin.sender_user.first_name, origin.sender_user.last_name].filter(Boolean).join(" ");
    case "hidden_user":
      return origin.sender_user_name;
    case "chat":
      return origin.author_signature ? `${origin.author_signature} (${chatName(origin.sender_chat)})` : chatName(origin.sender_chat);
    case "channel":
      return origin.author_signature ? `${origin.author_signature} (${chatName(origin.chat)})` : chatName(origin.chat);
  }
}

/** Texte envoyé à Elio pour un message transféré : du contenu à ranger, pas une demande de l'utilisateur. */
export function forwardedText(origin: TgMessageOrigin, text: string): string {
  return `Message transféré de ${originName(origin) || "quelqu'un"} (à ranger) :\n« ${text} »`;
}

/** Commande en tête de message (« /start abc », « /stop@elio_bot ») : son nom et son argument. */
function command(text: string): { name: string; arg: string | null } | null {
  const m = /^\/([a-z]+)(?:@\w+)?(?:\s+(\S+))?\s*$/i.exec(text.trim());
  return m ? { name: m[1].toLowerCase(), arg: m[2] ?? null } : null;
}

/** Classe une mise à jour. Seuls les messages d'une conversation privée avec le bot comptent. */
export function classify(update: TgUpdate): Incoming {
  const msg = update.message;
  if (!msg || msg.chat.type !== "private" || msg.from?.is_bot) return { kind: "ignore" };
  const chatId = msg.chat.id;

  if (msg.voice || msg.audio || msg.video_note) return { kind: "voice", chatId };

  const body = (msg.text ?? msg.caption ?? "").trim();
  if (!body) return { kind: "unsupported", chatId };
  if (msg.forward_origin) return { kind: "text", chatId, text: forwardedText(msg.forward_origin, body) };

  const cmd = command(body);
  if (cmd?.name === "start") return { kind: "start", chatId, token: cmd.arg, username: msg.from?.username ?? null };
  if (cmd?.name === "stop") return { kind: "stop", chatId };
  return { kind: "text", chatId, text: body };
}

/** Lien qui ouvre la conversation avec le bot et lui envoie « /start <jeton> ». */
export function startLink(botUsername: string, token: string): string {
  return `https://t.me/${encodeURIComponent(botUsername)}?start=${encodeURIComponent(token)}`;
}

/** Découpe un long texte en morceaux acceptés par Telegram, de préférence à un saut de ligne. */
export function splitMessage(text: string, max = MAX_MESSAGE_LENGTH): string[] {
  const parts: string[] = [];
  let rest = text;
  while (rest.length > max) {
    const cut = rest.lastIndexOf("\n", max);
    const at = cut > max / 2 ? cut : max;
    parts.push(rest.slice(0, at));
    rest = rest.slice(at).replace(/^\n/, "");
  }
  if (rest) parts.push(rest);
  return parts;
}

/** Échappe le texte pour parse_mode HTML. */
export function escapeTgHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Notification Elio mise en forme pour Telegram : titre en gras, puis le texte. Trop longue pour un seul
 * message, elle part en texte brut : découper du HTML casserait une balise ou une entité, et Telegram la refuserait.
 */
export function notificationText(title: string, body: string): { text: string; html: boolean } {
  const html = `<b>${escapeTgHtml(title)}</b>\n${escapeTgHtml(body)}`;
  return html.length <= MAX_MESSAGE_LENGTH ? { text: html, html: true } : { text: `${title}\n${body}`, html: false };
}

// --- Réponses du bot ---

export const TEXTS = {
  notLinked:
    "Salut ! Je suis Elio, ton assistant de la vie de tous les jours.\n\nPour me parler ici, relie d'abord ton compte : dans l'app Elio, va dans Réglages > Telegram et touche « Relier Telegram ».",
  linked: "C'est fait, ton compte Elio est relié ! Écris-moi ici comme dans l'app : rendez-vous, tâches, infos sur tes proches… Tu peux aussi me transférer des messages à ranger.\n\n/stop pour délier ce chat.",
  badToken: "Ce lien a expiré ou a déjà servi. Dans l'app Elio, retourne dans Réglages > Telegram et touche à nouveau « Relier Telegram ».",
  otherAccount:
    "Ce chat est déjà relié à un autre compte Elio. Envoie /stop pour le délier, puis touche à nouveau « Relier Telegram » dans l'app.",
  unlinked: "Ce chat n'est plus relié à ton compte Elio. Tu peux le relier à nouveau depuis l'app (Réglages > Telegram).",
  voice: "Je ne sais pas encore écouter les messages vocaux. Écris-moi, ou utilise la dictée du clavier (le micro) : ça marche très bien !",
  unsupported: "Je ne lis que le texte pour l'instant. Écris-moi ce que tu veux que je range, ou transfère-moi un message texte.",
  failed: "Oups, je n'ai pas pu traiter ton message. Réessaie dans un instant.",
} as const;
