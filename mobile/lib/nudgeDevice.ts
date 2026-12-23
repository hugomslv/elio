// Pose et retire les notifs « Hey boss » sur le téléphone (ELIO-56). Notifications locales : elles partent
// même hors ligne et sans jeton Expo. Ce qu'il faut poser est décidé dans lib/nudgeLogic.ts.

import * as Notifications from "expo-notifications";
import { NUDGE_PREFIX, taskNudgeIds, type Nudge } from "./nudgeLogic";
import { canNotify, ensureChannel, readPermission } from "./pushDevice";
import { serialize } from "./serial";

export const DONE_ACTION = "done";
export const LATER_ACTION = "later";
/** Pas de « : » ni de « - » dans ce nom (contrainte d'expo-notifications). */
const TASK_CATEGORY = "elioTask";

/** Augmente à la déconnexion : une pose commencée pour l'ancien compte est abandonnée. */
let generation = 0;
export const nudgeGeneration = () => generation;

let category: Promise<unknown> | null = null;
/**
 * Les deux boutons ouvrent l'app : quand elle est fermée, un bouton qui agit en arrière-plan
 * n'est pas transmis de façon sûre, et la case resterait vide.
 */
function ensureCategory(): Promise<unknown> {
  category ??= Notifications.setNotificationCategoryAsync(TASK_CATEGORY, [
    { identifier: DONE_ACTION, buttonTitle: "Fait", options: { opensAppToForeground: true } },
    { identifier: LATER_ACTION, buttonTitle: "Plus tard", options: { opensAppToForeground: true } },
  ]).catch((err) => {
    category = null;
    throw err;
  });
  return category;
}

async function schedule(n: Nudge): Promise<void> {
  if (n.at <= Date.now()) return; // une date passée partirait tout de suite
  await Notifications.scheduleNotificationAsync({
    // Même identifiant = la notif déjà posée est remplacée.
    identifier: n.id,
    content: {
      title: n.title,
      body: n.body,
      sound: "default",
      data: { url: n.message ? "/messages" : "/", ...(n.message ? { message: n.message } : null), ...(n.taskId ? { taskId: n.taskId, title: n.body } : null) },
      ...(n.id.startsWith(`${NUDGE_PREFIX}after.`) ? { categoryIdentifier: TASK_CATEGORY } : null),
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: n.at, channelId: "default" },
  });
}

let wanted: { nudges: Nudge[]; generation: number } | null = null;
const apply = serialize(async () => {
  const job = wanted;
  if (!job || job.generation !== generation) return;
  const keep = new Set(job.nudges.map((n) => n.id));
  for (const { identifier } of await Notifications.getAllScheduledNotificationsAsync()) {
    if (identifier.startsWith(NUDGE_PREFIX) && !keep.has(identifier)) await Notifications.cancelScheduledNotificationAsync(identifier);
  }
  if (!job.nudges.length) return;
  await ensureChannel();
  await ensureCategory();
  for (const n of job.nudges) {
    if (wanted !== job || job.generation !== generation) return; // un calcul plus récent attend son tour
    await schedule(n);
  }
});

/** Remplace toutes les notifs en attente par celles-ci. */
export async function applyNudges(nudges: Nudge[], started: number): Promise<void> {
  // Calcul d'un compte déconnecté : il ne doit pas remplacer le nettoyage qui attend son tour.
  if (started !== generation) return;
  wanted = { nudges, generation: started };
  await apply();
}

/** Pose une seule notif, sans toucher aux autres (« Plus tard »). */
export async function scheduleNudge(n: Nudge): Promise<void> {
  if (wanted) {
    wanted = { ...wanted, nudges: [...wanted.nudges.filter((o) => o.id !== n.id), n] };
    return apply();
  }
  await ensureChannel();
  await ensureCategory();
  await schedule(n);
}

/** Tâche cochée : on ne demande plus rien à son sujet, et la question déjà affichée disparaît. */
export async function dropTaskNudges(taskId: string): Promise<void> {
  if (!canNotify()) return;
  const ids = taskNudgeIds(taskId);
  for (const id of ids) await Notifications.dismissNotificationAsync(id).catch(() => undefined);
  if (wanted) {
    // Retirée de la liste voulue : une pose en cours ne peut pas la remettre.
    wanted = { ...wanted, nudges: wanted.nudges.filter((n) => n.taskId !== taskId) };
    return apply();
  }
  for (const id of ids) await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
}

/** Déconnexion : plus aucune tâche de ce compte ne doit s'afficher. */
export async function clearNudges(): Promise<void> {
  generation += 1;
  wanted = { nudges: [], generation };
  if (canNotify()) await apply();
}

export async function nudgesAllowed(): Promise<boolean> {
  if (!canNotify()) return false;
  const p = await readPermission();
  return p.granted || !!p.provisional;
}
