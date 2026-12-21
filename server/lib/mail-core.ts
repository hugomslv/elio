// Logique pure des mails (sans réseau ni base) : lecture d'un message Gmail, nettoyage du texte
// envoyé à Claude, choix des mails à lire, et construction d'une réponse MIME (RFC 2822, UTF-8).

/** Partie d'un message Gmail (format « full »). */
export type GmailPart = {
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string; size?: number; attachmentId?: string };
  parts?: GmailPart[];
};

export type GmailMessage = {
  id: string;
  threadId?: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: GmailPart;
};

/** Taille maximale du texte d'un mail envoyé à Claude (caractères). */
export const MAX_MAIL_CHARS = 6000;

/** Valeur d'un en-tête (casse ignorée), ou null. */
export function header(part: GmailPart | undefined, name: string): string | null {
  const lower = name.toLowerCase();
  return part?.headers?.find((h) => h.name.toLowerCase() === lower)?.value ?? null;
}

// ---------- Choix des mails ----------

/** Libellés Gmail qui font ignorer un mail sans le lire : promos, réseaux sociaux, spam, corbeille, brouillons, envoyés. */
const SKIPPED_LABELS: Record<string, string> = {
  SPAM: "spam",
  TRASH: "corbeille",
  DRAFT: "brouillon",
  SENT: "envoyé par toi",
  CHAT: "discussion",
  CATEGORY_PROMOTIONS: "promotions",
  CATEGORY_SOCIAL: "réseaux sociaux",
};

/** Raison d'ignorer le mail, ou null s'il faut le lire. */
export function skipReason(labelIds: string[] | undefined): string | null {
  for (const l of labelIds ?? []) if (SKIPPED_LABELS[l]) return SKIPPED_LABELS[l];
  return null;
}

/** Requête de recherche Gmail du premier import : 14 jours au plus, sans promos, réseaux sociaux ni spam. */
export function initialQuery(days = 14): string {
  return `newer_than:${Math.min(Math.max(1, Math.floor(days)), 14)}d -category:promotions -category:social -in:spam -in:trash -in:chats -in:sent -in:drafts`;
}

/** Identifiants sans doublon, dans l'ordre, bornés. */
export function uniqueIds(ids: (string | null | undefined)[], max: number): string[] {
  return [...new Set(ids.filter((x): x is string => !!x))].slice(0, max);
}

// ---------- Texte du mail ----------

/** Décode du base64url (Gmail) vers du texte, dans le jeu de caractères annoncé (UTF-8 par défaut). */
export function decodeBase64Url(data: string, charset = "utf-8"): string {
  const bytes = Buffer.from(data, "base64url");
  try {
    return new TextDecoder(charset.toLowerCase(), { fatal: false }).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

function charsetOf(part: GmailPart): string {
  const ct = header(part, "content-type") ?? "";
  return /charset="?([\w-]+)"?/i.exec(ct)?.[1] ?? "utf-8";
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", eacute: "é", egrave: "è", agrave: "à", ccedil: "ç", euro: "€" };

/** HTML -> texte lisible : sans styles ni scripts, avec des retours à la ligne aux blocs. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6]|table|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name: string) => ENTITIES[name.toLowerCase()] ?? m);
}

/** Premier corps du type voulu, hors pièces jointes. */
function findBody(part: GmailPart | undefined, mime: string): string | null {
  if (!part) return null;
  if (part.mimeType === mime && !part.filename && part.body?.data) return decodeBase64Url(part.body.data, charsetOf(part));
  for (const child of part.parts ?? []) {
    const found = findBody(child, mime);
    if (found) return found;
  }
  return null;
}

/** Texte du mail : la version texte, sinon la version HTML convertie, sinon l'aperçu de Gmail. */
export function extractBody(msg: GmailMessage): string {
  const plain = findBody(msg.payload, "text/plain");
  if (plain?.trim()) return plain;
  const html = findBody(msg.payload, "text/html");
  if (html) return htmlToText(html);
  return msg.snippet ?? "";
}

/** Début d'une citation de l'échange précédent : tout ce qui suit est déjà connu. */
const QUOTE_START = [
  /^le .{3,120} a écrit\s*:?\s*$/i,
  /^on .{3,120} wrote\s*:?\s*$/i,
  /^am .{3,120} schrieb .{0,80}:?\s*$/i,
  /^-{2,}\s*(original message|message d'origine|ursprüngliche nachricht)/i,
];

/** Retire l'historique cité (« Le … a écrit : », lignes « > ») et les espaces en trop. */
export function stripQuoted(text: string): string {
  const out: string[] = [];
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (QUOTE_START.some((re) => re.test(line))) break;
    if (line.startsWith(">")) continue;
    out.push(line);
  }
  return out
    .join("\n")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Extrait nettoyé et borné, prêt pour Claude. */
export function cleanMailText(msg: GmailMessage, max = MAX_MAIL_CHARS): string {
  const text = stripQuoted(extractBody(msg));
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** Les en-têtes utiles d'un mail. */
export type MailHeaders = {
  from: string;
  to: string;
  subject: string;
  date: string | null;
  messageId: string | null;
  references: string | null;
  replyTo: string | null;
  listUnsubscribe: boolean;
};

export function mailHeaders(msg: GmailMessage): MailHeaders {
  const p = msg.payload;
  return {
    from: header(p, "from") ?? "",
    to: header(p, "to") ?? "",
    subject: header(p, "subject") ?? "(sans objet)",
    date: header(p, "date"),
    messageId: header(p, "message-id"),
    references: header(p, "references"),
    replyTo: header(p, "reply-to"),
    listUnsubscribe: !!header(p, "list-unsubscribe"),
  };
}

/** Date de réception (internalDate de Gmail, en ms), en ISO. */
export function receivedAt(msg: GmailMessage): string | null {
  const ms = Number(msg.internalDate);
  return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null;
}

// ---------- Adresses ----------

export type Address = { name: string | null; email: string };

/** « Jean Dupont <jean@x.ch> » -> { name, email }. */
export function parseAddress(raw: string): Address | null {
  // Une seule adresse : ni virgule, ni point-virgule, ni guillemet dans la partie e-mail (sinon « a@x,b@y » en ferait deux).
  const angle = /^\s*"?([^"<]*?)"?\s*<([^<>\s,;"()]+@[^<>\s,;"()]+)>\s*$/.exec(raw);
  if (angle) return { name: angle[1].trim() || null, email: angle[2].toLowerCase() };
  const bare = /([^\s<>,;"()]+@[^\s<>,;"()]+\.[a-z]{2,})/i.exec(raw);
  return bare ? { name: null, email: bare[1].toLowerCase() } : null;
}

/** Nom lisible de l'expéditeur : le nom affiché, sinon la partie avant @. */
export function senderName(raw: string): string {
  const a = parseAddress(raw);
  if (!a) return raw.trim() || "Inconnu";
  return a.name ?? a.email.split("@")[0];
}

/** Adresse automatique à laquelle on ne répond pas. */
export function isNoReply(email: string): boolean {
  return /(^|[._+-])(no-?reply|do-?not-?reply|ne-?pas-?repondre|notifications?|mailer-daemon|bounce)([._+-]|@)/i.test(email);
}

// ---------- Réponse MIME (RFC 2822 / RFC 2047) ----------

/** Pas de retour à la ligne dans un en-tête : sinon on pourrait y glisser d'autres en-têtes. */
export function safeHeader(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

/** Encode un en-tête non ASCII en mots encodés RFC 2047 (UTF-8, base64), découpés sous 75 caractères. */
export function encodeHeader(value: string): string {
  const clean = safeHeader(value);
  if (/^[\x20-\x7e]*$/.test(clean)) return clean;
  const words: string[] = [];
  let chunk = "";
  for (const ch of clean) {
    // 45 octets UTF-8 -> 60 caractères base64, + 12 d'enrobage : sous la limite de 75.
    if (Buffer.byteLength(chunk + ch, "utf8") > 45) {
      words.push(chunk);
      chunk = "";
    }
    chunk += ch;
  }
  if (chunk) words.push(chunk);
  return words.map((w) => `=?UTF-8?B?${Buffer.from(w, "utf8").toString("base64")}?=`).join("\r\n ");
}

/** Objet de la réponse : « Re: » ajouté une seule fois. */
export function replySubject(subject: string): string {
  const s = safeHeader(subject) || "(sans objet)";
  return /^(re|aw|réf?)\s*:/i.test(s) ? s : `Re: ${s}`;
}

export type ReplyInput = {
  from?: string | null;
  to: string;
  subject: string;
  body: string;
  inReplyTo?: string | null;
  references?: string | null;
};

/** Message complet (CRLF), corps en UTF-8 encodé en base64 découpé à 76 caractères. */
export function buildMime(r: ReplyInput): string {
  const refs = [r.references, r.inReplyTo].filter(Boolean).join(" ").trim();
  const headers = [
    r.from ? `From: ${encodeAddress(r.from)}` : null,
    `To: ${encodeAddress(r.to)}`,
    `Subject: ${encodeHeader(r.subject)}`,
    r.inReplyTo ? `In-Reply-To: ${safeHeader(r.inReplyTo)}` : null,
    refs ? `References: ${safeHeader(refs)}` : null,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
  ].filter((h): h is string => h !== null);
  const body = Buffer.from(r.body.replace(/\r?\n/g, "\r\n"), "utf8").toString("base64").replace(/.{76}(?=.)/g, "$&\r\n");
  return `${headers.join("\r\n")}\r\n\r\n${body}\r\n`;
}

/**
 * Une seule adresse, nom affiché encodé si besoin : « =?UTF-8?B?...?= <a@b.ch> ».
 * Un nom ASCII avec virgule, @ ou autre caractère spécial est mis entre guillemets : sinon « Dupont, Jean <j@x.ch> »
 * ou un nom piégé comme « pirate@x.ch, Maman » ajouterait un destinataire.
 */
export function encodeAddress(raw: string): string {
  const a = parseAddress(safeHeader(raw));
  if (!a) throw new Error("Adresse du destinataire invalide");
  const name = a.name?.replace(/["\\]/g, "").trim();
  if (!name) return a.email;
  const display = /^[\x20-\x7e]*$/.test(name) ? (/[()<>[\]:;@\\,."]/.test(name) ? `"${name}"` : name) : encodeHeader(name);
  return `${display} <${a.email}>`;
}

/** Champ `raw` attendu par Gmail (users.messages.send) : le message en base64url. */
export function toBase64Url(mime: string): string {
  return Buffer.from(mime, "utf8").toString("base64url");
}
