// Client typé de l'API Elio (dossier server/). Chaque appel porte le jeton Supabase.

import { DELETE_WORD } from "./accountDeletion";
import { clearDeviceToken, readDeviceToken } from "./deviceToken";
import { API_URL } from "./env";
import { errorMessage } from "./errors";
import { forgetDevice, once } from "./forgetDevice";
import { supabase } from "./supabase";
import type { Agenda } from "./agenda";
import type { DatesReply } from "./dates";
import type { DeviceContact, SyncBody, SyncResult } from "./iphoneLogic";
import type { SavedItem, ShareBody, ShareResult } from "./shareLogic";
import type {
  BriefPatch,
  BriefPlace,
  CalendarProvider,
  CalendarsStatus,
  Graph,
  IcalFeeds,
  MailDraft,
  MailOverview,
  Note,
  NoteDetail,
  NotePatch,
  Parcel,
  Person,
  PersonDetail,
  PlaceResult,
  PlannedMessage,
  Profile,
  ProfilePatch,
  Streak,
  TelegramStatus,
  TodayPlan,
  VoiceNoteBody,
} from "./types";

/** Erreur HTTP de l'API, avec le statut pour réagir (402 abonnement, 429 limite…). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Init = { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown };

function call(path: string, init: Init, accessToken: string): Promise<Response> {
  return fetch(`${API_URL}${path}`, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
      ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
}

/** Retire le jeton de notification côté serveur, sans la gestion du 401 (on est déjà en train de se déconnecter). */
async function unregisterWith(pushToken: string, accessToken: string): Promise<void> {
  const res = await call("/api/push/expo", { method: "DELETE", body: { token: pushToken } }, accessToken);
  if (!res.ok) throw new ApiError(res.status, errorMessage(res.status, {}));
}

/**
 * Déconnexion de cet appareil : le serveur oublie d'abord son jeton de notification (sinon le téléphone
 * recevrait encore les notifications du compte), ou à défaut l'app l'oublie localement ; puis la session
 * est fermée. `accessToken` donne le jeton d'accès à utiliser pour prévenir le serveur.
 */
export async function forgetDeviceAndSignOut(accessToken: () => Promise<string | null>): Promise<void> {
  await forgetDevice({ readToken: readDeviceToken, clearToken: clearDeviceToken, accessToken, unregister: unregisterWith });
  await supabase.auth.signOut();
}

/**
 * Réponse 401 : session expirée ou révoquée. On tente une dernière fois de rafraîchir la session,
 * juste pour retirer le jeton côté serveur, puis on déconnecte : l'app revient à l'écran de connexion.
 * Plusieurs requêtes en 401 en même temps ne déclenchent qu'une déconnexion.
 */
const signOutAfter401 = once(() =>
  forgetDeviceAndSignOut(async () => {
    const { data } = await supabase.auth.refreshSession();
    return data.session?.access_token ?? null;
  }),
);

export async function request<T>(path: string, init: Init = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiError(401, "Tu n'es pas connecté.");

  let res: Response;
  try {
    res = await call(path, init, token);
  } catch {
    throw new ApiError(0, errorMessage(0, {}));
  }

  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.ok) return json as T;

  if (res.status === 401) await signOutAfter401();
  throw new ApiError(res.status, errorMessage(res.status, json), json);
}

export const api = {
  today: () => request<TodayPlan>("/api/tasks"),
  /** Plusieurs jours d'agenda (écran Agenda, ELIO-20) : rendez-vous, cours et tâches. */
  agenda: (start: string, days: number) =>
    request<Agenda>(`/api/agenda?start=${encodeURIComponent(start)}&days=${days}`),
  /** Fêtes, jours fériés et vacances scolaires de la région (server/lib/dates.ts). */
  dates: () => request<DatesReply>("/api/dates"),
  setTaskDone: (id: string, done: boolean) => request<{ ok: true; streak?: Streak | null }>("/api/tasks", { method: "POST", body: { id, done } }),
  /** « Trouve-moi un créneau » pour une tâche à placer (ELIO-41). */
  placeTask: (id: string) => request<PlaceResult>(`/api/tasks/${encodeURIComponent(id)}/place`, { method: "POST" }),
  /** Supprime une tâche à placer (ELIO-41). */
  deleteTask: (id: string) => request<{ ok: true }>(`/api/tasks/${encodeURIComponent(id)}`, { method: "DELETE" }),
  /** `saved` : ce qu'Elio a rangé (absent sur un serveur d'avant ELIO-37). */
  /** La série de jours tenus (ELIO-42). */
  streak: () => request<Streak>("/api/streak"),
  send: (text: string) => request<{ reply: string; saved?: SavedItem[] }>("/api/message", { method: "POST", body: { text } }),
  /** Message, capture ou lien partagé depuis iOS (ELIO-19). */
  share: (body: ShareBody) => request<ShareResult>("/api/share", { method: "POST", body }),
  people: () => request<Person[]>("/api/people"),
  person: (id: string) => request<PersonDetail>(`/api/people/${encodeURIComponent(id)}`),
  /** Supprime la fiche, ses photos, ses souvenirs et ses liens. */
  deletePerson: (id: string) => request<{ ok: true }>(`/api/people/${encodeURIComponent(id)}`, { method: "DELETE" }),
  notes: () => request<Note[]>("/api/notes"),
  note: (id: string) => request<NoteDetail>(`/api/notes/${encodeURIComponent(id)}`),
  createNote: (body: NotePatch) => request<Note>("/api/notes", { method: "POST", body }),
  updateNote: (id: string, patch: NotePatch) =>
    request<Note>(`/api/notes/${encodeURIComponent(id)}`, { method: "PATCH", body: patch }),
  deleteNote: (id: string) => request<{ ok: true }>(`/api/notes/${encodeURIComponent(id)}`, { method: "DELETE" }),
  /** Note dictée (ELIO-28) : Elio la remet au propre, trouve le titre, les liens et les tags. */
  voiceNote: (text: string) => request<NoteDetail>("/api/notes/voice", { method: "POST", body: { text } satisfies VoiceNoteBody }),
  graph: () => request<Graph>("/api/graph"),
  /** Lien à usage unique pour connecter Google Agenda depuis le navigateur (ELIO-4). */
  googleLink: (opts: { gmail?: boolean } = {}) =>
    request<{ url: string }>("/api/google/link", { method: "POST", ...(opts.gmail ? { body: { gmail: true } } : {}) }),
  /** Jeton Expo de cet appareil, pour les notifications (ELIO-11). */
  registerPush: (token: string) => request<{ ok: true }>("/api/push/expo", { method: "POST", body: { token } }),
  /** Déconnecte Google Agenda (révocation côté Google). */
  googleDisconnect: () => request<{ googleConnected: false }>("/api/google", { method: "DELETE" }),
  /** Coupe Gmail dans Elio (l'agenda reste relié). */
  gmailDisconnect: () => request<{ gmailConnected: false }>("/api/google/gmail", { method: "DELETE" }),
  /** Courrier (ELIO-18) : colis, mails importants, réponses à valider. */
  mail: () => request<MailOverview>("/api/mail"),
  /** Messages WhatsApp à envoyer (ELIO-62). */
  plannedMessages: () => request<PlannedMessage[]>("/api/planned-messages"),
  deletePlannedMessage: (id: string) => request<{ ok: true }>(`/api/planned-messages/${encodeURIComponent(id)}`, { method: "DELETE" }),
  parcels: () => request<Parcel[]>("/api/parcels"),
  parcelReceived: (id: string) => request<{ ok: true }>(`/api/parcels/${encodeURIComponent(id)}`, { method: "PATCH", body: { received: true } }),
  updateDraft: (id: string, patch: { subject?: string; body?: string }) =>
    request<MailDraft>(`/api/mail/drafts/${encodeURIComponent(id)}`, { method: "PATCH", body: patch }),
  discardDraft: (id: string) => request<{ ok: true }>(`/api/mail/drafts/${encodeURIComponent(id)}`, { method: "DELETE" }),
  /** Le seul appel qui envoie un mail : après la confirmation de l'utilisateur. */
  sendDraft: (id: string) =>
    request<{ ok: true }>(`/api/mail/drafts/${encodeURIComponent(id)}/send`, { method: "POST", body: { confirm: true } }),
  profile: () => request<Profile>("/api/profile"),
  /** Prénom, lien HyperPlanning ou réglages ; renvoie le profil à jour. */
  updateProfile: (patch: ProfilePatch) => request<Profile>("/api/profile", { method: "PATCH", body: patch }),
  /** Telegram (ELIO-19b) : état, lien de liaison à usage unique, rappels, déliaison. */
  brief: () => request<BriefPlace>("/api/profile/brief"),
  saveBrief: (patch: BriefPatch) => request<BriefPlace>("/api/profile/brief", { method: "PATCH", body: patch }),
  telegram: () => request<TelegramStatus>("/api/telegram"),
  telegramLink: () => request<{ url: string; expiresAt: string }>("/api/telegram/link", { method: "POST" }),
  telegramNotify: (notify: boolean) => request<TelegramStatus>("/api/telegram", { method: "PATCH", body: { notify } }),
  telegramUnlink: () => request<TelegramStatus>("/api/telegram", { method: "DELETE" }),
  /** Autres agendas (ELIO-26) : état, agenda principal, iCloud (mot de passe pour app), Outlook (lien à usage unique). */
  calendars: () => request<CalendarsStatus>("/api/calendars"),
  setPrimaryCalendar: (primary: CalendarProvider) => request<CalendarsStatus>("/api/calendars", { method: "PATCH", body: { primary } }),
  linkIcloud: (appleId: string, appPassword: string) =>
    request<CalendarsStatus>("/api/calendars/icloud", { method: "POST", body: { appleId, appPassword } }),
  unlinkIcloud: () => request<CalendarsStatus>("/api/calendars/icloud", { method: "DELETE" }),
  outlookLink: () => request<{ url: string; expiresAt: string }>("/api/microsoft/link", { method: "POST" }),
  unlinkOutlook: () => request<CalendarsStatus>("/api/microsoft", { method: "DELETE" }),
  /** Apps de l'iPhone (ELIO-51) : agenda du téléphone, synchronisation, noms et anniversaires des Contacts. */
  linkIphone: () => request<CalendarsStatus>("/api/calendars/iphone", { method: "POST" }),
  unlinkIphone: () => request<CalendarsStatus>("/api/calendars/iphone", { method: "DELETE" }),
  icalFeeds: () => request<IcalFeeds>("/api/calendars/ical"),
  addIcalFeed: (label: string, url: string) => request<IcalFeeds>("/api/calendars/ical", { method: "POST", body: { label, url } }),
  removeIcalFeed: (id: string) => request<IcalFeeds>(`/api/calendars/ical?id=${encodeURIComponent(id)}`, { method: "DELETE" }),
  syncDevice: (body: SyncBody) => request<SyncResult>("/api/device/sync", { method: "POST", body }),
  importContacts: (people: DeviceContact[]) =>
    request<{ added: number; completed: number }>("/api/device/birthdays", { method: "POST", body: { people } }),
  /** Supprime définitivement le compte (ELIO-40) ; relançable après un échec partiel. */
  deleteAccount: () => request<{ deleted: true }>("/api/account", { method: "DELETE", body: { confirm: DELETE_WORD } }),
};
