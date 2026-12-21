// Google Agenda par l'API REST. Chaque utilisateur connecte son propre compte Google (refresh token dans profiles).

import { msToIsoLocal, TZ } from "./time";
import type { Busy } from "./planner";

const API = "https://www.googleapis.com/calendar/v3";
export const SCOPES = ["https://www.googleapis.com/auth/calendar", "openid", "email"];

export type GoogleAccount = { refreshToken: string; calendarId: string };

const cache = new Map<string, { token: string; exp: number }>();

async function accessToken(acc: GoogleAccount): Promise<string> {
  const hit = cache.get(acc.refreshToken);
  if (hit && hit.exp > Date.now() + 60_000) return hit.token;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env("GOOGLE_CLIENT_ID"),
      client_secret: env("GOOGLE_CLIENT_SECRET"),
      refresh_token: acc.refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error(`Google OAuth : ${res.status} ${await res.text()}`);
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cache.set(acc.refreshToken, { token: json.access_token, exp: Date.now() + json.expires_in * 1000 });
  return json.access_token;
}

async function call<T>(acc: GoogleAccount, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(API + path, {
    ...init,
    headers: { authorization: `Bearer ${await accessToken(acc)}`, "content-type": "application/json", ...init.headers },
  });
  if (!res.ok) throw new Error(`Google Agenda ${init.method ?? "GET"} ${path} : ${res.status} ${await res.text()}`);
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

const cal = (acc: GoogleAccount) => `/calendars/${encodeURIComponent(acc.calendarId)}`;

type GEvent = {
  id: string;
  summary?: string;
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
  transparency?: string;
  extendedProperties?: { private?: Record<string, string> };
};

/** Tout ce qui occupe l'agenda entre deux instants. Les journées entières ne bloquent pas. */
export async function listBusy(acc: GoogleAccount, from: number, to: number): Promise<Busy[]> {
  const params = new URLSearchParams({
    timeMin: new Date(from).toISOString(),
    timeMax: new Date(to).toISOString(),
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "2500",
  });
  const data = await call<{ items: GEvent[] }>(acc, `${cal(acc)}/events?${params}`);
  return data.items
    .filter((e) => e.start.dateTime && e.end.dateTime && e.transparency !== "transparent")
    .map((e) => {
      const taskId = e.extendedProperties?.private?.elioTask;
      return {
        id: taskId ?? e.id,
        title: e.summary ?? "(sans titre)",
        kind: taskId ? ("flexible" as const) : ("fixed" as const),
        start: Date.parse(e.start.dateTime!),
        end: Date.parse(e.end.dateTime!),
      };
    });
}

export async function createEvent(
  acc: GoogleAccount,
  input: { title: string; start: number; end: number; description?: string; taskId?: string },
): Promise<string> {
  const body = {
    summary: input.title,
    description: input.description,
    start: { dateTime: msToIsoLocal(input.start), timeZone: TZ },
    end: { dateTime: msToIsoLocal(input.end), timeZone: TZ },
    // Couleur "sauge" pour les tâches flexibles : on les distingue d'un coup d'œil.
    ...(input.taskId ? { colorId: "2", extendedProperties: { private: { elioTask: input.taskId } } } : {}),
  };
  const ev = await call<GEvent>(acc, `${cal(acc)}/events`, { method: "POST", body: JSON.stringify(body) });
  return ev.id;
}

export async function moveEvent(acc: GoogleAccount, eventId: string, start: number, end: number): Promise<void> {
  await call(acc, `${cal(acc)}/events/${encodeURIComponent(eventId)}`, {
    method: "PATCH",
    body: JSON.stringify({
      start: { dateTime: msToIsoLocal(start), timeZone: TZ },
      end: { dateTime: msToIsoLocal(end), timeZone: TZ },
    }),
  });
}

/** URL de consentement Google. `state` relie le retour au bon utilisateur. */
export function consentUrl(redirectUri: string, state: string): string {
  return (
    "https://accounts.google.com/o/oauth2/v2/auth?" +
    new URLSearchParams({
      client_id: env("GOOGLE_CLIENT_ID"),
      redirect_uri: redirectUri,
      response_type: "code",
      scope: SCOPES.join(" "),
      access_type: "offline",
      prompt: "consent",
      state,
    })
  );
}

/**
 * E-mail du compte Google lu dans l'id_token (OpenID Connect, scope « email »), ou null.
 * Pas de vérification de signature : on ne lit que l'id_token reçu directement de Google en HTTPS
 * en échange du code, ce que la norme OpenID Connect autorise (§3.1.3.7).
 */
export function emailFromIdToken(idToken: string | undefined): string | null {
  const payload = idToken?.split(".")[1];
  if (!payload) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { email?: unknown; email_verified?: unknown };
    return typeof claims.email === "string" && claims.email_verified !== false ? claims.email : null;
  } catch {
    return null;
  }
}

/** Échange le code de retour contre le refresh token et l'e-mail du compte Google relié. */
export async function exchangeCode(code: string, redirectUri: string): Promise<{ refreshToken?: string; email: string | null }> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env("GOOGLE_CLIENT_ID"),
      client_secret: env("GOOGLE_CLIENT_SECRET"),
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) throw new Error(`Google OAuth : ${res.status} ${await res.text()}`);
  const json = (await res.json()) as { refresh_token?: string; id_token?: string };
  return { refreshToken: json.refresh_token, email: emailFromIdToken(json.id_token) };
}

/**
 * Révoque l'accès chez Google. Un jeton déjà invalide (révoqué depuis le compte Google) n'est pas une erreur.
 * Renvoie false si Google n'a pas pu être joint : on déconnecte quand même côté Elio.
 */
export async function revokeToken(refreshToken: string): Promise<boolean> {
  cache.delete(refreshToken);
  try {
    const res = await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: refreshToken }),
    });
    if (res.ok || res.status === 400) return true;
    console.error("Google revoke", res.status, await res.text());
    return false;
  } catch (err) {
    console.error("Google revoke", err);
    return false;
  }
}

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} manquant`);
  return v;
}
