// Logique pure des notifications natives via le service push d'Expo (sans réseau ni base) : testée dans tests/expoPush.test.ts.
// Doc : https://docs.expo.dev/push-notifications/sending-notifications/

/** Expo accepte au plus 100 messages par requête. */
export const EXPO_BATCH_SIZE = 100;

/** Au plus 10 appareils par compte : au-delà, les jetons les moins récemment confirmés sont retirés. */
export const MAX_TOKENS_PER_USER = 10;

/** Jeton renvoyé par getExpoPushTokenAsync : « ExponentPushToken[…] » (ou l'ancien « ExpoPushToken[…] »). */
const TOKEN_RE = /^Expo(nent)?PushToken\[[^\]\s]{1,200}\]$/;

export function isExpoPushToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_RE.test(value);
}

export type ExpoMessage = {
  to: string;
  title: string;
  body: string;
  data: { url: string };
  sound: "default";
  priority: "high";
};

/** Réponse d'Expo pour un message : « ok » avec un identifiant de reçu, ou une erreur. */
export type ExpoTicket =
  | { status: "ok"; id: string }
  | { status: "error"; message: string; details?: { error?: string; expoPushToken?: string } };

export function chunk<T>(items: readonly T[], size = EXPO_BATCH_SIZE): T[][] {
  if (!Number.isInteger(size) || size < 1) throw new Error("taille de lot invalide");
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Un message par appareil, pour retrouver le jeton de chaque ticket (Expo les renvoie dans le même ordre). */
export function buildMessages(tokens: readonly string[], title: string, body: string, url: string): ExpoMessage[] {
  return tokens.map((to) => ({ to, title, body, data: { url }, sound: "default", priority: "high" }));
}

/** Ticket accepté par Expo : son reçu (livraison réelle à Apple ou Google) se lit plus tard. */
export type SentTicket = { id: string; token: string };

export type TicketOutcome = { sent: number; dead: string[]; errors: string[]; tickets: SentTicket[] };

/**
 * Lit les tickets d'un lot : compte les envois réussis, garde leurs identifiants pour lire les reçus,
 * repère les jetons à supprimer (DeviceNotRegistered : app désinstallée ou notifications coupées)
 * et garde les autres erreurs pour le journal.
 */
export function readTickets(messages: readonly ExpoMessage[], tickets: readonly ExpoTicket[]): TicketOutcome {
  const out: TicketOutcome = { sent: 0, dead: [], errors: [], tickets: [] };
  messages.forEach((m, i) => {
    const t = tickets[i];
    if (!t) out.errors.push(`${m.to} : pas de ticket`);
    else if (t.status === "ok") {
      out.sent++;
      if (typeof t.id === "string" && t.id) out.tickets.push({ id: t.id, token: m.to });
    }
    else if (t.details?.error === "DeviceNotRegistered") out.dead.push(t.details.expoPushToken ?? m.to);
    else out.errors.push(`${m.to} : ${t.details?.error ?? t.message}`);
  });
  return out;
}

/** Valide la forme de la réponse d'Expo à POST /push/send ; null si elle est inattendue. */
export function parseSendResponse(json: unknown): ExpoTicket[] | null {
  const data = (json as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return null;
  return data.every((t) => t && typeof t === "object" && ((t as ExpoTicket).status === "ok" || (t as ExpoTicket).status === "error"))
    ? (data as ExpoTicket[])
    : null;
}

/**
 * Jetons à retirer pour ne garder que les `max` plus récemment confirmés (last_used_at, ISO 8601).
 * Borne le nombre d'envois par compte : un compte ne peut pas accumuler des milliers de jetons.
 */
export function tokensToPrune(rows: readonly { token: string; last_used_at: string }[], max = MAX_TOKENS_PER_USER): string[] {
  return [...rows]
    .sort((a, b) => Date.parse(b.last_used_at) - Date.parse(a.last_used_at))
    .slice(max)
    .map((r) => r.token);
}

// --- Reçus (ELIO-14) ---
// Un ticket « ok » veut seulement dire qu'Expo a accepté le message. Le reçu, disponible quelques minutes
// plus tard et pendant 24 h, dit si Apple ou Google l'a livré : c'est là qu'apparaît le plus souvent
// DeviceNotRegistered (app désinstallée).

/** Expo accepte au plus 1000 identifiants de reçus par requête getReceipts. */
export const RECEIPTS_BATCH_SIZE = 1000;
/** On attend 15 min après l'envoi avant de lire les reçus (conseil d'Expo). */
export const RECEIPT_DELAY_MS = 15 * 60_000;
/** Expo efface les reçus au bout de 24 h : un ticket plus vieux sans reçu est abandonné. */
export const RECEIPT_TTL_MS = 24 * 60 * 60_000;

export type ExpoReceipt =
  | { status: "ok" }
  | { status: "error"; message: string; details?: { error?: string } };

/** Ticket mémorisé à l'envoi (table expo_push_tickets). */
export type StoredTicket = { id: string; token: string; owner: string; created_at: string };

/** Valide la réponse d'Expo à POST /push/getReceipts : { data: { <id>: reçu } } ; null si elle est inattendue. */
export function parseReceiptsResponse(json: unknown): Record<string, ExpoReceipt> | null {
  const data = (json as { data?: unknown } | null)?.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const out: Record<string, ExpoReceipt> = {};
  for (const [id, r] of Object.entries(data)) {
    const status = (r as { status?: unknown } | null)?.status;
    if (status !== "ok" && status !== "error") return null;
    out[id] = r as ExpoReceipt;
  }
  return out;
}

export type ReceiptOutcome = {
  /** Tickets à retirer de la table : reçu lu, ou trop vieux pour en avoir un. */
  settled: string[];
  /** Appareils désinscrits : leur jeton est à supprimer. */
  dead: StoredTicket[];
  errors: string[];
};

/** Lit les reçus d'un lot de tickets. Un ticket sans reçu attend le tick suivant, au plus 24 h. */
export function readReceipts(tickets: readonly StoredTicket[], receipts: Record<string, ExpoReceipt>, now: number): ReceiptOutcome {
  const out: ReceiptOutcome = { settled: [], dead: [], errors: [] };
  for (const t of tickets) {
    const r = Object.hasOwn(receipts, t.id) ? receipts[t.id] : undefined;
    if (!r) {
      if (now - Date.parse(t.created_at) >= RECEIPT_TTL_MS) out.settled.push(t.id);
      continue;
    }
    out.settled.push(t.id);
    if (r.status === "ok") continue;
    if (r.details?.error === "DeviceNotRegistered") out.dead.push(t);
    else out.errors.push(`${t.id} : ${r.details?.error ?? r.message}`);
  }
  return out;
}
