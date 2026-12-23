// Logique pure de l'introduction et des réglages : parcours, démo de bienvenue, créneaux horaires,
// validation, décision d'affichage et corps des requêtes PATCH /api/profile. Aucun module React Native ici.

import type { Mood } from "./mascot";
import type { PermissionState } from "./pushLogic";
import type { SavedItem } from "./shareLogic";
import type { MoveMode, ProfilePatch, Region, Rhythm } from "./types";

/** Clé AsyncStorage : l'introduction a été terminée ou passée sur cet appareil. */
export const ONBOARDING_DONE_KEY = "elio.onboarding.done";

/** Pas des sélecteurs d'heure, en minutes. */
export const SLOT_STEP = 30;

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "07:30" → 450. Renvoie NaN si l'heure n'est pas au format HH:MM. */
export function toMinutes(time: string): number {
  const m = HHMM.exec(time);
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
}

/** 450 → "07:30". */
export function fromMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function isValidTime(time: string): boolean {
  return HHMM.test(time);
}

/** Créneaux de `step` minutes entre `from` et `to` inclus (par défaut toute la journée, 00:00 → 23:30). */
export function timeSlots(from = "00:00", to = "23:30", step = SLOT_STEP): string[] {
  const start = toMinutes(from);
  const end = toMinutes(to);
  if (Number.isNaN(start) || Number.isNaN(end) || step <= 0 || start > end) return [];
  const slots: string[] = [];
  // On part du premier multiple du pas : 07:10 donne 07:30, 08:00…
  for (let t = Math.ceil(start / step) * step; t <= end; t += step) slots.push(fromMinutes(t));
  return slots;
}

/** Créneau le plus proche (une heure enregistrée à 07:10 s'affiche 07:00 dans le sélecteur). */
export function nearestSlot(time: string, slots: string[]): string {
  const target = toMinutes(time);
  if (Number.isNaN(target) || !slots.length) return slots[0] ?? time;
  return slots.reduce((best, s) => (Math.abs(toMinutes(s) - target) < Math.abs(toMinutes(best) - target) ? s : best));
}

/** Créneau voisin dans la liste (±1), borné aux extrémités. */
export function stepSlot(time: string, slots: string[], delta: 1 | -1): string {
  const i = slots.indexOf(nearestSlot(time, slots));
  return slots[Math.min(slots.length - 1, Math.max(0, i + delta))] ?? time;
}

/** Vérifie le rythme saisi. Renvoie un message lisible, ou null si tout va bien. */
export function rhythmIssue(r: Rhythm): string | null {
  if (!isValidTime(r.dayStart) || !isValidTime(r.dayEnd) || !isValidTime(r.morningTime)) {
    return "Choisis des heures au format HH:MM.";
  }
  const start = toMinutes(r.dayStart);
  const end = toMinutes(r.dayEnd);
  if (start >= end) return "Ton coucher doit venir après ton réveil.";
  if (end - start < 6 * 60) return "Ta journée doit durer au moins 6 heures.";
  const morning = toMinutes(r.morningTime);
  if (morning < start || morning >= end) return "La to-do du matin doit arriver entre ton réveil et ton coucher.";
  return null;
}

/** Prénom nettoyé, ou un message si on ne peut pas l'enregistrer. */
export function cleanFirstName(raw: string): { value: string } | { error: string } {
  const value = raw.trim().replace(/\s+/g, " ");
  if (!value) return { error: "Dis-moi comment tu t'appelles." };
  if (value.length > 50) return { error: "Ton prénom est trop long (50 caractères max.)." };
  return { value };
}

/**
 * Lien HyperPlanning nettoyé : vide → null (supprimer le lien), webcal:// → https://
 * (les liens d'abonnement sont parfois donnés sous cette forme).
 */
export function cleanIcalUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  return value.replace(/^webcals?:\/\//i, "https://");
}

/** Ce qu'on veut changer dans le profil ; les champs absents ne sont pas envoyés. */
export type ProfileChanges = {
  firstName?: string;
  rhythm?: Partial<Rhythm>;
  moveMode?: MoveMode;
  hyperplanningUrl?: string;
  /** Jours de repos de la série (ELIO-42). */
  restDays?: number[];
  region?: Region;
  /** L'introduction est terminée ou passée : le compte s'en souvient pour les autres appareils. */
  onboarded?: true;
};

/** Corps de PATCH /api/profile : seulement ce qui change, au format attendu par le serveur. */
export function profilePatch(changes: ProfileChanges): ProfilePatch {
  const body: ProfilePatch = {};
  if (changes.firstName !== undefined) {
    const name = cleanFirstName(changes.firstName);
    if ("value" in name) body.first_name = name.value;
  }
  const settings: NonNullable<ProfilePatch["settings"]> = {};
  for (const key of ["dayStart", "dayEnd", "morningTime"] as const) {
    const t = changes.rhythm?.[key];
    if (t !== undefined && isValidTime(t)) settings[key] = t;
  }
  if (changes.moveMode) settings.moveMode = changes.moveMode;
  if (changes.restDays) settings.restDays = changes.restDays;
  if (changes.region) settings.region = changes.region;
  if (Object.keys(settings).length) body.settings = settings;
  if (changes.hyperplanningUrl !== undefined) body.hyperplanning_url = cleanIcalUrl(changes.hyperplanningUrl);
  if (changes.onboarded) body.onboarded = true;
  return body;
}

/**
 * Faut-il montrer l'introduction ? Oui pour un compte sans prénom qui ne l'a ni terminée
 * ni passée, ni sur cet appareil (`done`) ni sur un autre (`onboarded`, lu dans le profil) ;
 * et toujours quand elle est déjà en cours ou que l'utilisateur demande à la revoir (`replay`).
 * Tant que le profil n'a pas pu être lu (chargement, réseau), on ne la montre pas.
 */
export function shouldShowOnboarding(input: {
  profileLoaded: boolean;
  firstName: string | null | undefined;
  done: boolean;
  onboarded?: boolean;
  replay?: boolean;
}): boolean {
  if (input.replay) return true;
  if (!input.profileLoaded || input.done || input.onboarded) return false;
  return !input.firstName?.trim();
}

/**
 * Accorder le drapeau local et celui du compte, une fois le profil lu :
 *  - remember : le compte l'a déjà vue ailleurs, on le retient aussi ici (lancement hors ligne) ;
 *  - upload : vue sur cet appareil avant que le serveur la mémorise (version précédente), on le lui dit ;
 *  - none : rien à faire.
 */
export function onboardingSync(localDone: boolean, accountDone: boolean | undefined): "remember" | "upload" | "none" {
  if (accountDone === true) return localDone ? "none" : "remember";
  // undefined : serveur pas encore à jour, il refuserait le champ.
  return localDone && accountDone === false ? "upload" : "none";
}

/** Attente maximale du profil au lancement, sous l'écran de lancement. */
export const PROFILE_FIRST_LOAD_MS = 6000;

/** Rejette la promesse si elle n'a pas abouti à temps (réseau qui ne répond pas). */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/** Durée lisible en heures : 900 → "15 h", 930 → "15 h 30". */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

/** "07:30" → "7 h 30", "08:00" → "8 h" : l'heure telle qu'on la dit. */
export function spokenTime(time: string): string {
  const total = toMinutes(time);
  if (Number.isNaN(total)) return time;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

/**
 * Aperçu de la journée pour la frise : positions en fraction de 24 h et phrase de résumé.
 * null si le rythme n'est pas valide (la frise s'efface, le message d'erreur prend le relais).
 */
export function dayPreview(r: Rhythm): { start: number; end: number; morning: number; summary: string } | null {
  if (rhythmIssue(r)) return null;
  const start = toMinutes(r.dayStart);
  const end = toMinutes(r.dayEnd);
  const day = 24 * 60;
  return {
    start: start / day,
    end: end / day,
    morning: toMinutes(r.morningTime) / day,
    summary: `Je place tes tâches dans ces ${formatDuration(end - start)}. Ta to-do arrive à ${spokenTime(r.morningTime)}.`,
  };
}

// ---------- Parcours (ELIO-37) ----------

/** Les écrans de l'introduction, dans l'ordre : chaque écran porte une seule idée. */
export const ONBOARDING_STEPS = ["bienvenue", "prenom", "rythme", "lieu", "agendas", "proches", "notifications", "message"] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** Adresse de chaque écran dans app/onboarding/. */
const STEP_ROUTES = {
  bienvenue: "/onboarding",
  prenom: "/onboarding/name",
  rythme: "/onboarding/rhythm",
  lieu: "/onboarding/place",
  agendas: "/onboarding/calendar",
  proches: "/onboarding/people",
  notifications: "/onboarding/notifications",
  message: "/onboarding/message",
} as const satisfies Record<OnboardingStep, string>;
export type OnboardingRoute = (typeof STEP_ROUTES)[OnboardingStep];

export function stepRoute(step: OnboardingStep): OnboardingRoute {
  return STEP_ROUTES[step];
}

/** Numéro de l'écran, à partir de 1. */
export function stepNumber(step: OnboardingStep): number {
  return ONBOARDING_STEPS.indexOf(step) + 1;
}

/** Écran suivant, ou null après le dernier. */
export function nextStep(step: OnboardingStep): OnboardingStep | null {
  return ONBOARDING_STEPS[stepNumber(step)] ?? null;
}

/** Remplissage de la barre de progression (0 à 1) : le premier écran en montre déjà un peu. */
export function stepProgress(step: OnboardingStep): number {
  return stepNumber(step) / ONBOARDING_STEPS.length;
}

/** Libellé lu par VoiceOver sur la barre de progression. */
export function stepLabel(step: OnboardingStep): string {
  return `Étape ${stepNumber(step)} sur ${ONBOARDING_STEPS.length}`;
}

// ---------- Démo de bienvenue : « tu dis → Elio range » ----------

/** La phrase en vrac, telle qu'on la dirait. */
export const DEMO_PHRASE = "dentiste jeudi 14h, appeler mamie, anniv de Léa le 3 mars";

export type DemoKind = "event" | "task" | "person";
export type DemoCard = { kind: DemoKind; label: string; title: string; detail: string };

/** Ce qu'Elio en tire : un rendez-vous, une tâche, une personne. */
export const DEMO_CARDS: readonly DemoCard[] = [
  { kind: "event", label: "Rendez-vous", title: "Dentiste", detail: "jeu. 14:00" },
  { kind: "task", label: "Tâche", title: "Appeler mamie", detail: "To-do" },
  { kind: "person", label: "Personne", title: "Léa", detail: "Anniv le 3 mars" },
];

/** Rythme de la démo, en millisecondes. */
export const DEMO_TIMING = { start: 700, perChar: 34, think: 900, perCard: 420, rest: 1600 } as const;

/** Durée totale de la démo : au-delà, plus rien ne bouge. */
export const DEMO_DURATION =
  DEMO_TIMING.start + DEMO_PHRASE.length * DEMO_TIMING.perChar + DEMO_TIMING.think + DEMO_CARDS.length * DEMO_TIMING.perCard + DEMO_TIMING.rest;

export type DemoState = {
  /** Nombre de caractères de la phrase déjà écrits. */
  typed: number;
  /** Nombre de cartes rangées. */
  cards: number;
  /** Humeur de la mascotte : elle écoute la phrase, réfléchit, puis est contente de son rangement. */
  mood: Mood;
};

/** État de la démo `elapsed` ms après son début (fonction pure : l'écran n'a qu'à l'afficher). */
export function demoState(elapsed: number): DemoState {
  const t = Math.max(0, Number.isFinite(elapsed) ? elapsed : DEMO_DURATION);
  const { start, perChar, think, perCard, rest } = DEMO_TIMING;
  const typingEnd = start + DEMO_PHRASE.length * perChar;
  const cardsStart = typingEnd + think;
  const cardsEnd = cardsStart + DEMO_CARDS.length * perCard;
  if (t < start) return { typed: 0, cards: 0, mood: "repos" };
  if (t < typingEnd) return { typed: Math.floor((t - start) / perChar), cards: 0, mood: "ecoute" };
  const typed = DEMO_PHRASE.length;
  if (t < cardsStart) return { typed, cards: 0, mood: "reflechit" };
  const cards = Math.min(DEMO_CARDS.length, Math.floor((t - cardsStart) / perCard) + 1);
  return { typed, cards, mood: t < cardsEnd + rest ? "content" : "repos" };
}

/** État final de la démo (« Réduire les animations » : on montre directement le résultat). */
export const DEMO_FINAL: DemoState = demoState(DEMO_DURATION);

// ---------- Notifications ----------

/**
 * Ce que montre l'écran Notifications :
 *  - ask : jamais demandé, on propose d'activer ;
 *  - on : déjà autorisé ;
 *  - off : refusé, seuls les Réglages du téléphone peuvent les rallumer ;
 *  - unavailable : pas de notifications sur cet appareil (web).
 */
export type NotificationsView = "ask" | "on" | "off" | "unavailable";

export function notificationsView(available: boolean, perm: PermissionState | null): NotificationsView {
  if (!available) return "unavailable";
  if (!perm) return "ask";
  if (perm.granted || perm.provisional) return "on";
  return perm.status === "undetermined" && perm.canAskAgain ? "ask" : "off";
}

// ---------- Premier message ----------

/** Longueur maximale du premier message (alignée sur le champ de saisie). */
export const FIRST_MESSAGE_MAX = 2000;

/** Vérifie le premier message. Renvoie un message lisible, ou null s'il peut partir. */
export function firstMessageIssue(text: string): string | null {
  const clean = text.trim();
  if (!clean) return "Écris-moi au moins une chose à faire.";
  if (clean.length > FIRST_MESSAGE_MAX) return `C'est un peu long : ${FIRST_MESSAGE_MAX} caractères au maximum.`;
  return null;
}

/** Humeur de la mascotte sur le premier message : elle écoute, réfléchit pendant l'envoi, puis est contente. */
export function firstMessageMood(s: { sending: boolean; sent: boolean; failed: boolean }): Mood {
  if (s.sending) return "reflechit";
  if (s.sent) return "content";
  return s.failed ? "repos" : "ecoute";
}

/** Titre du récapitulatif après le premier message. */
export function recapTitle(saved: readonly SavedItem[]): string {
  if (!saved.length) return "C'est noté";
  return saved.length === 1 ? "J'ai rangé 1 chose" : `J'ai rangé ${saved.length} choses`;
}

/**
 * Sous-titre du récapitulatif. Rien de rangé (Elio pose une question, n'a pas compris, ou serveur d'avant
 * ELIO-37) : on ne prétend pas que tout est dans l'agenda.
 */
export function recapSubtitle(saved: readonly SavedItem[]): string {
  const home = "Tu me retrouves sur l'accueil, avec l'orbe.";
  return saved.length ? `Tout est déjà dans ton agenda et ta to-do. ${home}` : home;
}
