// Logique pure de l'introduction et des réglages : créneaux horaires, validation, décision
// d'affichage et corps des requêtes PATCH /api/profile. Aucun module React Native ici.

import type { MoveMode, ProfilePatch, Rhythm } from "./types";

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
