import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

/**
 * Client serveur (clé service role). Ne jamais l'utiliser côté navigateur.
 * Chaque requête doit filtrer sur `owner` = l'utilisateur connecté.
 */
export function db(): SupabaseClient {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY doivent être définis");
    client = createClient(url, key, { auth: { persistSession: false } });
  }
  return client;
}

export type Profile = {
  user_id: string;
  first_name: string | null;
  timezone: string;
  google_refresh_token: string | null;
  google_calendar_id: string;
  hyperplanning_url: string | null;
  settings: Record<string, unknown>;
  /** Introduction terminée ou passée, sur n'importe quel appareil (migration 011). */
  onboarded_at: string | null;
  /** Gmail accordé et activé (migration 009). */
  gmail_enabled?: boolean;
} & Billing &
  BriefPlace;

/** Ville et trajet habituel pour la météo et le train du brief du matin (migration 022) ; absents d'une base plus ancienne. */
export type BriefPlace = {
  home_place?: string | null;
  home_lat?: number | null;
  home_lon?: number | null;
  commute_from?: string | null;
  commute_to?: string | null;
};

/** État de l'abonnement, tenu à jour par le webhook Stripe (migration 002). */
export type SubscriptionStatus = "trialing" | "active" | "past_due" | "canceled" | "none";

export type Billing = {
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  subscription_status: SubscriptionStatus;
  subscription_plan: "monthly" | "yearly" | null;
  current_period_end: string | null;
  past_due_since: string | null;
  trial_ends_at: string | null;
};

export type Person = {
  id: string;
  name: string;
  birthday: string | null;
  grp: string | null;
  facts: string[];
  interests: string[];
  gift_ideas: string[];
  relations: { name: string; type: string }[];
  /** Ce que la personne est pour l'utilisateur (« Sœur », « Ami »…), migration 018 ; absent sur une base plus ancienne. */
  relation_to_me?: string | null;
};

/** Un rappel de l'iPhone tel qu'Elio l'a vu pour la dernière fois. `due` : « AAAA-MM-JJ ». */
export type ReminderState = { title: string; due: string | null; done: boolean };

export type TaskRow = {
  id: string;
  title: string;
  duration_min: number;
  deadline: string | null;
  earliest: string | null;
  priority: number;
  status: "todo" | "done" | "dropped";
  school_ok: boolean;
  postpone_count: number;
  scheduled_start: string | null;
  scheduled_end: string | null;
  /** Id de l'événement dans l'agenda qui le porte (nom historique : Google à l'origine). */
  gcal_event_id: string | null;
  /** Agenda qui porte l'événement (migration 013) ; null = Google. */
  calendar_provider?: "google" | "icloud" | "outlook" | "iphone" | null;
  /** Rappel de l'iPhone dont la tâche est la copie (migration 019), et son état à la dernière synchronisation. */
  reminder_id?: string | null;
  reminder_state?: ReminderState | null;
};

export function unwrap<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

export async function getProfile(userId: string): Promise<Profile> {
  const found = unwrap<Profile | null>(await db().from("profiles").select("*").eq("user_id", userId).maybeSingle());
  if (found) return found;
  return unwrap<Profile>(await db().from("profiles").insert({ user_id: userId }).select().single());
}

/**
 * Comptes pour qui les routines tournent : Google relié, ou introduction terminée (ELIO-36). Un compte qui n'a que
 * l'agenda de l'iPhone, iCloud ou Outlook reçoit donc aussi sa to-do du matin et ses anniversaires.
 */
const ACTIVE = "google_refresh_token.not.is.null,onboarded_at.not.is.null";

/** Les comptes pour qui les routines du matin et du soir tournent. */
export async function connectedProfiles(): Promise<Profile[]> {
  return unwrap<Profile[]>(await db().from("profiles").select("*").or(ACTIVE));
}

/**
 * Une page de ces comptes, triés par user_id, après `after` (pagination par curseur) :
 * le tick ne charge jamais tous les comptes d'un coup (ELIO-17).
 */
export async function connectedProfilesPage(after: string | null, limit: number): Promise<Profile[]> {
  let q = db().from("profiles").select("*").or(ACTIVE);
  if (after) q = q.gt("user_id", after);
  return unwrap<Profile[]>(await q.order("user_id").limit(limit));
}
