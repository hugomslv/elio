// Outlook / Microsoft 365 par Microsoft Graph. Application multi-locataire qui accepte aussi les comptes
// personnels (outlook.com, hotmail) : point d'accès « common ». Le refresh token est chiffré en base et
// Microsoft en donne un nouveau à chaque rafraîchissement : on garde toujours le dernier.

import { createHash } from "node:crypto";
import { EVENT_PROPERTY, TASK_PROPERTY, type CalendarBusy, type CalendarProvider, type EventInput } from "./types";

const AUTHORITY = "https://login.microsoftonline.com/common/oauth2/v2.0";
const GRAPH = "https://graph.microsoft.com/v1.0";

export const MICROSOFT_SCOPES = ["openid", "email", "offline_access", "https://graph.microsoft.com/Calendars.ReadWrite"];

/** Propriété étendue nommée qui porte l'id de la tâche d'Elio (GUID propre à Elio, fixe). */
export const TASK_PROP_ID = `String {5b0f3c8e-9a41-4d1e-b7a2-3e6c1f0d8a57} Name ${TASK_PROPERTY}`;

/** Propriété étendue qui marque un rendez-vous fixe créé par Elio (même GUID). */
export const EVENT_PROP_ID = `String {5b0f3c8e-9a41-4d1e-b7a2-3e6c1f0d8a57} Name ${EVENT_PROPERTY}`;

/** Au plus autant d'agendas lus par compte (anniversaires et jours fériés sont des journées entières, ignorées). */
const MAX_CALENDARS = 10;
const MAX_PAGES = 10;

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} manquant`);
  return v;
}

/** URL de consentement Microsoft. `state` est le jeton à usage unique qui désigne l'utilisateur. */
export function consentUrl(redirectUri: string, state: string): string {
  return (
    `${AUTHORITY}/authorize?` +
    new URLSearchParams({
      client_id: env("MICROSOFT_CLIENT_ID"),
      response_type: "code",
      redirect_uri: redirectUri,
      response_mode: "query",
      scope: MICROSOFT_SCOPES.join(" "),
      prompt: "select_account",
      state,
    })
  );
}

/** Compte Microsoft lu dans l'id_token reçu directement de Microsoft (e-mail, sinon identifiant de connexion). */
export function accountFromIdToken(idToken: string | undefined): string | null {
  const payload = idToken?.split(".")[1];
  if (!payload) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { email?: unknown; preferred_username?: unknown };
    const v = typeof claims.email === "string" ? claims.email : claims.preferred_username;
    return typeof v === "string" && v ? v : null;
  } catch {
    return null;
  }
}

type TokenResponse = { access_token: string; refresh_token?: string; expires_in: number; id_token?: string };

async function token(params: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(`${AUTHORITY}/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env("MICROSOFT_CLIENT_ID"), client_secret: env("MICROSOFT_CLIENT_SECRET"), ...params }),
  });
  // Le corps peut citer la requête : on ne garde que le code d'erreur.
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(`Microsoft OAuth : ${res.status} ${body.error ?? ""}`.trim());
  }
  return (await res.json()) as TokenResponse;
}

/** Échange le code de retour contre le refresh token et le compte relié. */
export async function exchangeCode(code: string, redirectUri: string): Promise<{ refreshToken?: string; account: string | null }> {
  const json = await token({ code, redirect_uri: redirectUri, grant_type: "authorization_code", scope: MICROSOFT_SCOPES.join(" ") });
  return { refreshToken: json.refresh_token, account: accountFromIdToken(json.id_token) };
}

// ---------- Conversion des événements (pur) ----------

export type GraphEvent = {
  id: string;
  subject?: string | null;
  start: { dateTime: string; timeZone?: string };
  end: { dateTime: string; timeZone?: string };
  showAs?: string;
  isAllDay?: boolean;
  isCancelled?: boolean;
  /** Vrai si l'utilisateur organise l'événement : toujours le cas de ceux qu'Elio crée, jamais d'une invitation reçue. */
  isOrganizer?: boolean;
  singleValueExtendedProperties?: { id: string; value: string }[];
};

/** Heure Graph en UTC (en-tête Prefer: outlook.timezone="UTC") : « 2026-12-22T09:00:00.0000000 ». */
function graphTime(t: { dateTime: string; timeZone?: string }): number {
  const iso = /[zZ]|[+-]\d\d:\d\d$/.test(t.dateTime) ? t.dateTime : `${t.dateTime}Z`;
  return Date.parse(iso);
}

/** Un événement Graph -> créneau occupé, ou null s'il ne bloque pas (journée entière, libre, annulé). */
export function graphEventToBusy(e: GraphEvent): CalendarBusy | null {
  if (e.isAllDay || e.isCancelled || e.showAs === "free") return null;
  const start = graphTime(e.start);
  const end = graphTime(e.end);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return null;
  const prop = (id: string) => e.singleValueExtendedProperties?.find((p) => p.id.toLowerCase() === id.toLowerCase())?.value;
  const taskId = prop(TASK_PROP_ID);
  return {
    id: taskId ?? `outlook:${e.id}`,
    title: e.subject || "(sans titre)",
    kind: taskId ? "flexible" : "fixed",
    start,
    end,
    // La marque seule ne suffit pas : une invitation reçue (isOrganizer faux) n'est jamais un rendez-vous d'Elio.
    ...(!taskId && prop(EVENT_PROP_ID) === "1" && e.isOrganizer === true ? { elioEventId: e.id } : {}),
  };
}

const graphDate = (ms: number) => ({ dateTime: new Date(ms).toISOString().replace("Z", ""), timeZone: "UTC" });

/** Corps d'un événement Graph créé par Elio. */
export function graphEventBody(input: EventInput) {
  return {
    subject: input.title,
    ...(input.description ? { body: { contentType: "text", content: input.description } } : {}),
    start: graphDate(input.start),
    end: graphDate(input.end),
    ...(input.taskId
      ? { categories: ["Elio"], singleValueExtendedProperties: [{ id: TASK_PROP_ID, value: input.taskId }] }
      : { singleValueExtendedProperties: [{ id: EVENT_PROP_ID, value: "1" }] }),
  };
}

// ---------- Fournisseur ----------

export type OutlookAccount = {
  /** Identifiant de la ligne calendar_accounts (clé du cache des jetons d'accès). */
  id: string;
  refreshToken: string;
  /** Appelé quand Microsoft donne un nouveau refresh token, pour l'enregistrer (chiffré). */
  onRefreshToken: (refreshToken: string) => Promise<void>;
};

/**
 * Jetons d'accès en mémoire, par compte. `source` : empreinte du refresh token qui l'a obtenu. Si la ligne a été
 * reliée à un autre compte Microsoft (même id, nouveau refresh token), l'ancien jeton d'accès n'est pas réutilisé.
 */
const cache = new Map<string, { token: string; exp: number; source: string }>();

const fingerprint = (refreshToken: string) => createHash("sha256").update(refreshToken).digest("hex");

async function accessToken(acc: OutlookAccount): Promise<string> {
  const hit = cache.get(acc.id);
  if (hit && hit.source === fingerprint(acc.refreshToken) && hit.exp > Date.now() + 60_000) return hit.token;
  const json = await token({ refresh_token: acc.refreshToken, grant_type: "refresh_token", scope: MICROSOFT_SCOPES.join(" ") });
  if (json.refresh_token && json.refresh_token !== acc.refreshToken) {
    acc.refreshToken = json.refresh_token;
    await acc.onRefreshToken(json.refresh_token);
  }
  cache.set(acc.id, { token: json.access_token, exp: Date.now() + json.expires_in * 1000, source: fingerprint(acc.refreshToken) });
  return json.access_token;
}

/** Oublie le jeton d'accès en mémoire (compte délié). */
export function forgetAccessToken(accountId: string): void {
  cache.delete(accountId);
}

async function graph(acc: OutlookAccount, pathOrUrl: string, init: RequestInit = {}): Promise<Response> {
  const url = pathOrUrl.startsWith("https://") ? pathOrUrl : GRAPH + pathOrUrl;
  if (!url.startsWith(`${GRAPH}/`)) throw new Error("Adresse Microsoft Graph inattendue");
  return fetch(url, {
    ...init,
    signal: AbortSignal.timeout(15_000),
    headers: {
      authorization: `Bearer ${await accessToken(acc)}`,
      "content-type": "application/json",
      prefer: 'outlook.timezone="UTC"',
      ...init.headers,
    },
  });
}

async function graphJson<T>(acc: OutlookAccount, path: string, init: RequestInit = {}): Promise<T> {
  const res = await graph(acc, path, init);
  if (!res.ok) throw new Error(`Outlook ${init.method ?? "GET"} : ${res.status}`);
  return (await res.json()) as T;
}

export function outlookProvider(acc: OutlookAccount): CalendarProvider {
  return {
    id: "outlook",
    async listBusy(from, to) {
      const calendars = await graphJson<{ value: { id: string }[] }>(acc, "/me/calendars?$select=id&$top=50");
      const params = new URLSearchParams({
        startDateTime: new Date(from).toISOString(),
        endDateTime: new Date(to).toISOString(),
        $top: "250",
        $select: "id,subject,start,end,showAs,isAllDay,isCancelled,isOrganizer",
        $expand: `singleValueExtendedProperties($filter=id eq '${TASK_PROP_ID}' or id eq '${EVENT_PROP_ID}')`,
      });
      const lists = await Promise.all(
        calendars.value.slice(0, MAX_CALENDARS).map(async (c) => {
          const out: CalendarBusy[] = [];
          let next: string | undefined = `/me/calendars/${encodeURIComponent(c.id)}/calendarView?${params}`;
          for (let page = 0; next && page < MAX_PAGES; page++) {
            const data: { value: GraphEvent[]; "@odata.nextLink"?: string } = await graphJson(acc, next);
            for (const e of data.value) {
              const busy = graphEventToBusy(e);
              if (busy) out.push(busy);
            }
            next = data["@odata.nextLink"];
          }
          return out;
        }),
      );
      return lists.flat().sort((a, b) => a.start - b.start);
    },
    async createEvent(input) {
      const ev = await graphJson<{ id: string }>(acc, "/me/events", { method: "POST", body: JSON.stringify(graphEventBody(input)) });
      return ev.id;
    },
    async updateEvent(eventId, input) {
      const res = await graph(acc, `/me/events/${encodeURIComponent(eventId)}`, {
        method: "PATCH",
        body: JSON.stringify({ subject: input.title, start: graphDate(input.start), end: graphDate(input.end) }),
      });
      if (!res.ok) throw new Error(`Outlook PATCH : ${res.status}`);
    },
    async deleteEvent(eventId) {
      const res = await graph(acc, `/me/events/${encodeURIComponent(eventId)}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404) throw new Error(`Outlook DELETE : ${res.status}`);
    },
  };
}
