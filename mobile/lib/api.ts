// Client typé de l'API Elio (dossier server/). Chaque appel porte le jeton Supabase.

import { API_URL } from "./env";
import { errorMessage } from "./errors";
import { supabase } from "./supabase";
import type {
  Graph,
  MailDraft,
  MailOverview,
  Note,
  NoteDetail,
  NotePatch,
  Parcel,
  Person,
  PersonDetail,
  Profile,
  ProfilePatch,
  TodayPlan,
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

async function request<T>(path: string, init: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown } = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiError(401, "Tu n'es pas connecté.");

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(0, errorMessage(0, {}));
  }

  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.ok) return json as T;

  // Session expirée ou révoquée : on déconnecte, l'app revient à l'écran de connexion.
  if (res.status === 401) await supabase.auth.signOut();
  throw new ApiError(res.status, errorMessage(res.status, json), json);
}

export const api = {
  today: () => request<TodayPlan>("/api/tasks"),
  setTaskDone: (id: string, done: boolean) => request<{ ok: true }>("/api/tasks", { method: "POST", body: { id, done } }),
  send: (text: string) => request<{ reply: string }>("/api/message", { method: "POST", body: { text } }),
  people: () => request<Person[]>("/api/people"),
  person: (id: string) => request<PersonDetail>(`/api/people/${encodeURIComponent(id)}`),
  notes: () => request<Note[]>("/api/notes"),
  note: (id: string) => request<NoteDetail>(`/api/notes/${encodeURIComponent(id)}`),
  createNote: (body: NotePatch) => request<Note>("/api/notes", { method: "POST", body }),
  updateNote: (id: string, patch: NotePatch) =>
    request<Note>(`/api/notes/${encodeURIComponent(id)}`, { method: "PATCH", body: patch }),
  deleteNote: (id: string) => request<{ ok: true }>(`/api/notes/${encodeURIComponent(id)}`, { method: "DELETE" }),
  graph: () => request<Graph>("/api/graph"),
  /** Lien à usage unique pour connecter Google Agenda depuis le navigateur (ELIO-4). */
  googleLink: (opts: { gmail?: boolean } = {}) =>
    request<{ url: string }>("/api/google/link", { method: "POST", ...(opts.gmail ? { body: { gmail: true } } : {}) }),
  /** Jeton Expo de cet appareil, pour les notifications (ELIO-11). */
  registerPush: (token: string) => request<{ ok: true }>("/api/push/expo", { method: "POST", body: { token } }),
  unregisterPush: (token: string) => request<{ ok: true }>("/api/push/expo", { method: "DELETE", body: { token } }),
  /** Déconnecte Google Agenda (révocation côté Google). */
  googleDisconnect: () => request<{ googleConnected: false }>("/api/google", { method: "DELETE" }),
  /** Coupe Gmail dans Elio (l'agenda reste relié). */
  gmailDisconnect: () => request<{ gmailConnected: false }>("/api/google/gmail", { method: "DELETE" }),
  /** Courrier (ELIO-18) : colis, mails importants, réponses à valider. */
  mail: () => request<MailOverview>("/api/mail"),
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
};
