// Réglages modifiables par l'utilisateur : validation des changements et vue renvoyée aux apps.

import { z } from "zod";
import { canUseElio, PRICING, TRIAL_DAYS } from "./billing-core";
import { Region } from "./dates";
import type { Profile } from "./db";
import { gmailOn } from "./gmailSwitch";
import { googleStatus } from "./googleToken";
import { LEGAL } from "./legal";
import { DEFAULT_SETTINGS, type Settings } from "./planner";

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const time = (label: string) => z.string().regex(HHMM, `${label} : format attendu HH:MM (ex. 07:30)`);

const meal = z
  .object({ start: time("Début du repas"), end: time("Fin du repas") })
  .strict()
  .refine((m) => m.start < m.end, "Un repas doit finir après avoir commencé");

/** Réglages du planificateur que l'utilisateur peut changer (tous optionnels : on envoie seulement ce qui change). */
export const SettingsPatch = z
  .object({
    dayStart: time("Début de journée"),
    dayEnd: time("Fin de journée"),
    meals: z.array(meal).max(5, "5 repas au maximum"),
    bufferMin: z.number().int("La marge est un nombre entier de minutes").min(0, "La marge va de 0 à 60 minutes").max(60, "La marge va de 0 à 60 minutes"),
    morningTime: time("Heure du programme du matin"),
    eveningTime: time("Heure du bilan du soir"),
    moveMode: z.enum(["auto", "ask"], "moveMode vaut « auto » ou « ask »"),
    schoolTasks: z.enum(["none", "small"], "schoolTasks vaut « none » ou « small »"),
    restDays: z
      .array(z.number().int("Jour de repos inconnu").min(1, "Jour de repos inconnu").max(7, "Jour de repos inconnu"))
      .max(6, "Garde au moins un jour actif par semaine")
      .refine((d) => new Set(d).size === d.length, "Un jour de repos est en double"),
    /** Pays, canton ou zone scolaire, études : fêtes, jours fériés et vacances (lib/dates.ts). */
    region: Region,
  })
  .partial()
  .strict();

export const ProfilePatch = z
  .object({
    first_name: z
      .string()
      .trim()
      .min(1, "Le prénom ne peut pas être vide")
      .max(50, "Le prénom est trop long (50 caractères max.)")
      .nullable(),
    hyperplanning_url: z
      .url({ protocol: /^https$/, error: "Le lien HyperPlanning doit être une adresse https://" })
      .max(2000, "Le lien HyperPlanning est trop long")
      .nullable(),
    settings: SettingsPatch,
    /** L'introduction a été terminée ou passée : on ne la remontre sur aucun appareil. */
    onboarded: z.literal(true, "onboarded vaut true"),
  })
  .partial()
  .strict();

export type ProfilePatch = z.infer<typeof ProfilePatch>;

/** Réglages effectifs : défauts, puis ce qui est enregistré, puis le changement demandé. */
export function mergeSettings(stored: Record<string, unknown>, patch: z.infer<typeof SettingsPatch> = {}): Settings {
  return { ...DEFAULT_SETTINGS, ...(stored as Partial<Settings>), ...patch };
}

/** Vérifications qui portent sur plusieurs champs à la fois. Renvoie un message d'erreur, ou null. */
export function checkSettings(s: Settings): string | null {
  if (s.dayStart >= s.dayEnd) return "La journée doit commencer avant de finir (dayStart < dayEnd)";
  return null;
}

/** Premier message d'erreur zod, lisible tel quel par l'utilisateur. */
export function firstIssue(err: z.ZodError): string {
  const issue = err.issues[0];
  if (!issue) return "Réglages invalides";
  if (issue.code === "unrecognized_keys") return `Champ inconnu : ${issue.keys.join(", ")}`;
  return issue.message;
}

/** Ce que les apps voient du profil. Jamais le refresh token Google. */
export function profileView(p: Profile, email: string | null, now = Date.now()) {
  const google = googleStatus(p.google_refresh_token);
  return {
    firstName: p.first_name,
    timezone: p.timezone,
    email,
    googleConnected: google === "connected",
    /** « reconnect » : jeton illisible (clé absente ou changée), l'app affiche « Reconnecte Google ». */
    googleStatus: google,
    gmailConnected: google === "connected" && gmailOn(p),
    hyperplanningConnected: !!p.hyperplanning_url,
    onboarded: !!p.onboarded_at,
    settings: mergeSettings(p.settings),
    /** Adresse d'aide (lib/legal.ts), pour « Signaler cette réponse ». null tant qu'elle n'est pas remplie : l'app ouvre /aide. */
    supportEmail: LEGAL.email.trim() || null,
    /** Abonnement, pour la carte des réglages et l'écran Abonnement de l'app (ELIO-46). Aucun identifiant Stripe. */
    subscription: {
      status: p.subscription_status,
      plan: p.subscription_plan,
      trialEndsAt: p.trial_ends_at,
      currentPeriodEnd: p.current_period_end,
      access: canUseElio(p, now),
    },
    /** Tarifs du site (CHF), même source que la page /prix : l'app n'en garde aucun en dur. */
    pricing: { monthly: PRICING.monthly.amount, yearly: PRICING.yearly.amount, trialDays: TRIAL_DAYS },
  };
}
