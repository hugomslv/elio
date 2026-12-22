// Google Agenda (API REST) derrière l'interface commune des agendas. Code d'origine de gcal.ts, comportement inchangé.

import { accessToken, type GoogleAccount } from "../gcal";
import type { Busy } from "../planner";
import { msToIsoLocal, TZ } from "../time";
import { TASK_PROPERTY, type CalendarProvider } from "./types";

const API = "https://www.googleapis.com/calendar/v3";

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

/** Pages lues au plus (2 500 événements chacune) : l'horizon va jusqu'à 90 jours (ELIO-38). */
const MAX_PAGES = 4;

/** Tout ce qui occupe l'agenda entre deux instants. Les journées entières ne bloquent pas. */
export async function listBusy(acc: GoogleAccount, from: number, to: number): Promise<Busy[]> {
  const params = new URLSearchParams({
    timeMin: new Date(from).toISOString(),
    timeMax: new Date(to).toISOString(),
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "2500",
  });
  const items: GEvent[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const data = await call<{ items: GEvent[]; nextPageToken?: string }>(acc, `${cal(acc)}/events?${params}`);
    items.push(...data.items);
    if (!data.nextPageToken) break;
    params.set("pageToken", data.nextPageToken);
  }
  return items
    .filter((e) => e.start.dateTime && e.end.dateTime && e.transparency !== "transparent")
    .map((e) => {
      const taskId = e.extendedProperties?.private?.[TASK_PROPERTY];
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
    ...(input.taskId ? { colorId: "2", extendedProperties: { private: { [TASK_PROPERTY]: input.taskId } } } : {}),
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

/** Supprime un événement ; déjà supprimé (404, 410) n'est pas une erreur. */
export async function deleteEvent(acc: GoogleAccount, eventId: string): Promise<void> {
  const path = `${cal(acc)}/events/${encodeURIComponent(eventId)}`;
  const res = await fetch(API + path, { method: "DELETE", headers: { authorization: `Bearer ${await accessToken(acc)}` } });
  if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error(`Google Agenda DELETE ${path} : ${res.status} ${await res.text()}`);
}

export function googleProvider(acc: GoogleAccount): CalendarProvider {
  return {
    id: "google",
    listBusy: (from, to) => listBusy(acc, from, to),
    createEvent: (input) => createEvent(acc, input),
    updateEvent: (eventId, input) => moveEvent(acc, eventId, input.start, input.end),
    deleteEvent: (eventId) => deleteEvent(acc, eventId),
  };
}
