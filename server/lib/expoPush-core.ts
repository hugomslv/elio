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

export type TicketOutcome = { sent: number; dead: string[]; errors: string[] };

/**
 * Lit les tickets d'un lot : compte les envois réussis, repère les jetons à supprimer
 * (DeviceNotRegistered : app désinstallée ou notifications coupées) et garde les autres erreurs pour le journal.
 */
export function readTickets(messages: readonly ExpoMessage[], tickets: readonly ExpoTicket[]): TicketOutcome {
  const out: TicketOutcome = { sent: 0, dead: [], errors: [] };
  messages.forEach((m, i) => {
    const t = tickets[i];
    if (!t) out.errors.push(`${m.to} : pas de ticket`);
    else if (t.status === "ok") out.sent++;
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
