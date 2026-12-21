// Quand lancer les routines de chaque utilisateur : logique pure, sans base ni réseau.
// Le tick (toutes les 15 min) demande ici quelles routines sont dues, dans le fuseau de l'utilisateur.

import { DEFAULT_SETTINGS } from "./planner";
import { addDays, localToMs, MIN, todayLocal, userTimeZone } from "./time";

export type RoutineName = "morning" | "evening";

/** Après l'heure choisie, on rattrape un tick manqué pendant 3 heures, jamais au-delà. */
export const CATCH_UP_MIN = 180;

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Réglage de l'heure de chaque routine. */
const SETTING: Record<RoutineName, "morningTime" | "eveningTime"> = { morning: "morningTime", evening: "eveningTime" };

export type ScheduleProfile = { timezone: string | null; settings: Record<string, unknown> };

export type DueRoutine = { routine: RoutineName; localDate: string };

/** Clé d'une routine déjà lancée, pour l'ensemble `alreadyRan`. */
export const runKey = (routine: RoutineName, localDate: string) => `${routine}:${localDate}`;

/** Heure choisie par l'utilisateur pour une routine, ou l'heure par défaut si le réglage est absent ou invalide. */
export function routineTime(settings: Record<string, unknown>, routine: RoutineName): string {
  const value = settings[SETTING[routine]];
  return typeof value === "string" && HHMM.test(value) ? value : DEFAULT_SETTINGS[SETTING[routine]];
}

/**
 * Routines à lancer maintenant : l'heure choisie est passée (dans le fuseau de l'utilisateur)
 * depuis moins de CATCH_UP_MIN minutes, et la routine n'a pas encore tourné pour ce jour local.
 * On regarde aussi la veille : un bilan prévu à 23 h 30 se rattrape encore après minuit.
 */
export function dueRoutines(now: number, profile: ScheduleProfile, alreadyRan: ReadonlySet<string>): DueRoutine[] {
  const tz = userTimeZone(profile.timezone);
  const today = todayLocal(now, tz);
  const due: DueRoutine[] = [];
  for (const routine of ["morning", "evening"] as const) {
    const time = routineTime(profile.settings, routine);
    for (const localDate of [addDays(today, -1), today]) {
      const at = localToMs(localDate, time, tz);
      if (now >= at && now < at + CATCH_UP_MIN * MIN && !alreadyRan.has(runKey(routine, localDate))) {
        due.push({ routine, localDate });
      }
    }
  }
  return due;
}
