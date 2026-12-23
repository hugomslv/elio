// Logique pure de la section « Autres agendas » des Réglages (ELIO-26) : iCloud, Outlook, agenda principal.

import type { AuthSessionResult } from "./googleResult";
import type { CalendarProvider, CalendarsStatus, TodayPlan } from "./types";

export const CALENDAR_RETURN_URL = "elio://calendar-connected";

export const CALENDAR_LABELS: Record<CalendarProvider, string> = {
  google: "Google Agenda",
  icloud: "Apple (iCloud)",
  outlook: "Outlook",
  iphone: "Calendrier de l'iPhone",
};

/** Étapes pour créer un mot de passe pour app Apple (Apple refuse le vrai mot de passe en CalDAV). */
export const APP_PASSWORD_STEPS = [
  "Ouvre account.apple.com et connecte-toi (la double authentification doit être active).",
  "Connexion et sécurité > Mots de passe pour app > «\u00a0+\u00a0».",
  "Nomme-le «\u00a0Elio\u00a0», puis copie le code de la forme xxxx-xxxx-xxxx-xxxx.",
];

/** Mot de passe pour app collé : sans espaces, en minuscules. */
export function normalizeAppPassword(raw: string): string {
  return raw.replace(/\s+/g, "").toLowerCase();
}

/** Problème à montrer avant l'envoi, ou null. */
export function icloudIssue(appleId: string, appPassword: string): string | null {
  if (!/^\S+@\S+\.\S+$/.test(appleId.trim())) return "Entre ton identifiant Apple (une adresse e-mail).";
  if (!/^[a-z]{4}-[a-z]{4}-[a-z]{4}-[a-z]{4}$/.test(normalizeAppPassword(appPassword))) {
    return "Colle un mot de passe pour app (xxxx-xxxx-xxxx-xxxx), pas ton mot de passe Apple.";
  }
  return null;
}

/** Agendas reliés, dans l'ordre d'affichage : ceux qu'on peut choisir comme agenda principal. */
export function connectedCalendars(status: CalendarsStatus | null): CalendarProvider[] {
  if (!status) return [];
  const out: CalendarProvider[] = status.google.connected ? ["google"] : [];
  for (const p of ["iphone", "icloud", "outlook"] as const) if (status.accounts.some((a) => a.provider === p)) out.push(p);
  return out;
}

/** Compte relié d'un fournisseur (identifiant Apple, compte Microsoft), ou null. */
export function accountOf(status: CalendarsStatus | null, provider: Exclude<CalendarProvider, "google">): string | null | undefined {
  const found = status?.accounts.find((a) => a.provider === provider);
  return found ? (found.account ?? "") : undefined;
}

export type CalendarOutcome = "connected" | "cancelled" | "expired" | "error" | "unavailable";

/** Retour de la connexion Outlook (elio://calendar-connected?provider=outlook&status=...). */
export function calendarOutcome(result: AuthSessionResult): CalendarOutcome {
  if (result.type !== "success" || !result.url) return "cancelled";
  const status = /[?&]status=([a-z_]+)/.exec(result.url)?.[1];
  if (status === "connected" || status === "cancelled" || status === "expired" || status === "unavailable") return status;
  return "error";
}

/** Phrase à montrer après la connexion Outlook, ou null si tout va bien. */
export function calendarOutcomeMessage(outcome: CalendarOutcome): string | null {
  switch (outcome) {
    case "connected":
      return null;
    case "cancelled":
      return "Connexion à Outlook annulée. Tu peux réessayer quand tu veux.";
    case "expired":
      return "Le lien de connexion a expiré. Relance la connexion.";
    case "unavailable":
      return "Outlook n'est pas encore disponible. Réessaie plus tard.";
    case "error":
      return "Microsoft n'a pas confirmé la connexion. Réessaie dans un instant.";
  }
}

/** On n'ouvre que le lien de départ du serveur d'Elio, jamais une adresse inattendue. */
export function isOutlookStartLink(url: string, apiUrl: string): boolean {
  try {
    const u = new URL(url);
    return u.origin === new URL(apiUrl).origin && u.pathname === "/api/microsoft/start" && !!u.searchParams.get("t");
  } catch {
    return false;
  }
}

/**
 * Le serveur sait-il relier Google (clés présentes) ? `null` tant qu'on ne sait pas : on n'affiche pas encore
 * le bouton, pour ne pas proposer une connexion qui échouerait. Un serveur plus ancien, sans le champ, le propose.
 */
export function googleAvailable(status: CalendarsStatus | null | undefined): boolean | null {
  if (!status) return null;
  return status.available.google ?? true;
}

/** Gmail est-il en service (GMAIL_ENABLED sur le serveur) ? Au moindre doute, non : l'app n'en parle alors nulle part. */
export function gmailAvailable(status: CalendarsStatus | null | undefined): boolean | null {
  if (!status) return null;
  return status.available.gmail ?? false;
}

/** Nom d'un lien iCal : 40 caractères au plus (comme le serveur). */
export const ICAL_LABEL_MAX = 40;

/** « École », « ecole », « ÉCOLE » : le lien de l'école, dont les événements sont des cours (comme sur le serveur). */
export function isSchoolLabel(label: string): boolean {
  return label.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase() === "ecole";
}

/** Problème à montrer avant d'ajouter un lien iCal, ou null. Le serveur, lui, lit le lien pour vérifier que c'est un agenda. */
export function icalIssue(label: string, url: string): string | null {
  if (!label.trim()) return "Donne un nom à cet agenda (par ex. « Moodle » ou « Sport »).";
  if (label.trim().length > ICAL_LABEL_MAX) return `Le nom est trop long (${ICAL_LABEL_MAX} caractères max.).`;
  if (!/^(https|webcals?):\/\/\S+$/i.test(url.trim())) return "Colle un lien iCal qui commence par https:// ou webcal://.";
  return null;
}

/**
 * Ligne de l'écran Aujourd'hui quand un lien iCal ne répond pas (ELIO-38, ELIO-52), ou null.
 * Un ancien serveur ne donne que `schoolUnavailable` : on parle alors de HyperPlanning, comme avant.
 */
export function feedsDownText(plan: Pick<TodayPlan, "schoolUnavailable" | "unavailableFeeds"> | null | undefined): string | null {
  const labels = plan?.unavailableFeeds;
  if (labels?.length) {
    const names = labels.map((l) => `«\u00a0${l}\u00a0»`);
    const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} et ${names.at(-1)}` : names[0];
    return labels.length > 1
      ? `${list} ne répondent pas : leurs événements n'apparaissent pas pour l'instant.`
      : `${list} ne répond pas : ses événements n'apparaissent pas pour l'instant.`;
  }
  return plan?.schoolUnavailable ? "HyperPlanning ne répond pas : tes cours n'apparaissent pas pour l'instant." : null;
}
