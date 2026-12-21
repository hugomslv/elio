// Gmail par l'API REST (pas de SDK) : même compte Google et même refresh token que l'agenda.

import { accessToken, type GoogleAccount } from "./gcal";
import type { GmailMessage } from "./mail-core";

const API = "https://gmail.googleapis.com/gmail/v1/users/me";
/** Un appel qui traîne ne doit pas bloquer tout le tick. */
const TIMEOUT_MS = 15_000;

/** Erreur de l'API Gmail, avec le statut HTTP (404 : historique expiré, 401/403 : accès retiré). */
export class GmailError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(acc: GoogleAccount, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(API + path, {
    ...init,
    headers: { authorization: `Bearer ${await accessToken(acc)}`, "content-type": "application/json", ...init.headers },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // Le corps d'erreur peut citer le contenu d'un mail : on ne garde que le statut.
  if (!res.ok) throw new GmailError(res.status, `Gmail ${init.method ?? "GET"} ${path.split("?")[0]} : ${res.status}`);
  return (await res.json()) as T;
}

/** Adresse du compte et historyId actuel de la boîte. */
export async function gmailProfile(acc: GoogleAccount): Promise<{ emailAddress: string; historyId: string }> {
  return call(acc, "/profile");
}

/** Identifiants des mails qui répondent à une recherche Gmail (les plus récents d'abord). */
export async function searchIds(acc: GoogleAccount, q: string, max: number): Promise<string[]> {
  const ids: string[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({ q, maxResults: String(Math.min(100, max - ids.length)) });
    if (pageToken) params.set("pageToken", pageToken);
    const page = await call<{ messages?: { id: string }[]; nextPageToken?: string }>(acc, `/messages?${params}`);
    ids.push(...(page.messages ?? []).map((m) => m.id));
    pageToken = page.nextPageToken;
  } while (pageToken && ids.length < max);
  return ids.slice(0, max);
}

/**
 * Mails arrivés dans la boîte de réception depuis `startHistoryId`. `null` si l'historique a expiré
 * (Gmail le garde environ une semaine) ou s'il y a trop de pages : il faut alors repartir d'une recherche.
 */
export async function historySince(
  acc: GoogleAccount,
  startHistoryId: string,
  maxPages = 10,
): Promise<{ ids: string[]; historyId: string } | null> {
  const ids: string[] = [];
  let pageToken: string | undefined;
  let historyId = startHistoryId;
  for (let page = 0; page < maxPages; page++) {
    const params = new URLSearchParams({ startHistoryId, historyTypes: "messageAdded", labelId: "INBOX", maxResults: "500" });
    if (pageToken) params.set("pageToken", pageToken);
    let res: { history?: { messagesAdded?: { message: { id: string } }[] }[]; historyId: string; nextPageToken?: string };
    try {
      res = await call(acc, `/history?${params}`);
    } catch (err) {
      if (err instanceof GmailError && err.status === 404) return null;
      throw err;
    }
    for (const h of res.history ?? []) for (const a of h.messagesAdded ?? []) ids.push(a.message.id);
    historyId = res.historyId;
    pageToken = res.nextPageToken;
    if (!pageToken) return { ids, historyId };
  }
  return null;
}

/** Un mail complet (en-têtes, libellés, corps). */
export async function getMessage(acc: GoogleAccount, id: string): Promise<GmailMessage> {
  return call(acc, `/messages/${encodeURIComponent(id)}?format=full`);
}

/** Envoie un message MIME déjà encodé en base64url, dans le fil de discussion d'origine. */
export async function sendRaw(acc: GoogleAccount, raw: string, threadId: string | null): Promise<string> {
  const sent = await call<{ id: string }>(acc, "/messages/send", {
    method: "POST",
    body: JSON.stringify(threadId ? { raw, threadId } : { raw }),
  });
  return sent.id;
}
