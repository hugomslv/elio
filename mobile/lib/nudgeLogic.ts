// Logique pure des petites notifs « Hey boss » (ELIO-56), sans module natif : testée dans tests/nudgeLogic.test.ts.
// Elles sont posées sur le téléphone (pas de serveur, pas de jeton Expo, pas d'IA) et recalculées à chaque
// chargement de la journée. Ce fichier décide lesquelles poser ; lib/nudgeDevice.ts les pose.

import { addDaysIso, type AgendaDay } from "./agenda";
import { formatDuration } from "./format";
import type { PlanTask } from "./types";
import { wallClockMs, zonedClock } from "./widgetData";

export type NudgePrefs = {
  /** Interrupteur général. */
  on: boolean;
  /** « Hey boss, dans 10 min : … » */
  before: boolean;
  /** « C'est fait, boss ? » à la fin d'une tâche. */
  after: boolean;
  /** Quelques points dans la journée. */
  day: boolean;
  /** Fêtes, jours fériés et vacances (lib/dates.ts), et ceux qu'on ne veut pas : « meres », « feries »… */
  dates: boolean;
  datesOff: string[];
  /** Heures calmes "HH:MM" ; les mêmes heures = jamais. Peuvent passer minuit. */
  quietFrom: string;
  quietTo: string;
};

export const DEFAULT_NUDGES: NudgePrefs = { on: true, before: true, after: true, day: true, dates: true, datesOff: [], quietFrom: "22:00", quietTo: "07:00" };

export const nudgePrefsKey = (userId: string) => `elio.nudges.${userId}`;
export const snoozeKey = (userId: string) => `elio.nudges.snoozed.${userId}`;

const isTime = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** Réglages enregistrés ; ce qui manque ou est abîmé reprend la valeur par défaut. */
export function parseNudgePrefs(raw: string | null): NudgePrefs {
  const out = { ...DEFAULT_NUDGES };
  let saved: Record<string, unknown> | null = null;
  try {
    saved = raw ? JSON.parse(raw) : null;
  } catch {
    return out;
  }
  if (!saved || typeof saved !== "object") return out;
  for (const k of ["on", "before", "after", "day", "dates"] as const) if (typeof saved[k] === "boolean") out[k] = saved[k];
  for (const k of ["quietFrom", "quietTo"] as const) if (isTime(saved[k])) out[k] = saved[k];
  if (Array.isArray(saved.datesOff)) out.datesOff = saved.datesOff.filter((k): k is string => typeof k === "string");
  return out;
}

/** Tâches remises à plus tard depuis une notif : identifiant et moment du rappel (ms). */
export type Snoozes = Record<string, number>;

export function parseSnoozes(raw: string | null, now: number): Snoozes {
  try {
    const saved = Object.entries(JSON.parse(raw ?? "{}") ?? {});
    return Object.fromEntries(saved.filter((e): e is [string, number] => typeof e[1] === "number" && e[1] > now));
  } catch {
    return {};
  }
}

export type Nudge = { id: string; at: number; title: string; body: string; taskId?: string; /** Message WhatsApp à ouvrir au toucher (ELIO-62). */ message?: { to: string; text: string }; /** Écran ouvert au toucher ; l'accueil par défaut. */ url?: string };

/** Toutes nos notifs portent ce préfixe : on ne touche jamais aux autres. */
export const NUDGE_PREFIX = "elio.nudge.";
export const afterId = (taskId: string) => `${NUDGE_PREFIX}after.${taskId}`;
const beforeTaskId = (taskId: string) => `${NUDGE_PREFIX}before.${taskId}`;
/** Les notifs d'une tâche, à retirer dès qu'elle est cochée. */
export const taskNudgeIds = (taskId: string) => [beforeTaskId(taskId), afterId(taskId)];

export const BEFORE_MIN = 10;
/** On laisse finir avant de demander. */
export const AFTER_MIN = 5;
export const SNOOZE_MIN = 30;
/** iOS garde les 64 notifs en attente les plus proches et jette les autres : on reste en dessous. */
export const MAX_NUDGES = 60;
/** Places gardées pour les dates importantes : posées des mois à l'avance, elles arrivent même sans rouvrir l'app. */
export const MAX_DATE_NUDGES = 20;
/** Places gardées pour les messages à envoyer (ELIO-62). Il en reste toujours au moins 20 pour la journée. */
export const MAX_MESSAGE_NUDGES = 20;
/** Jours d'agenda lus. */
export const NUDGE_DAYS = 7;
/** Les tâches bougent d'un jour à l'autre (report du soir) : au-delà de demain, on ne parle que des rendez-vous. */
const TASK_DAYS = 2;
const MIDDAY = "12:30";
const AFTERNOON = "17:30";
/** Un point de la journée se tait s'il tombe à moins de 10 min d'une autre notif. */
const DAY_GAP_MS = 10 * 60_000;

const MIN = 60_000;

/** Instant (ms) d'une heure locale dans le fuseau du profil ; à défaut, celui de l'appareil. */
export function zonedMs(date: string, time: string, tz?: string | null): number {
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  if (tz) {
    try {
      const wall = Date.UTC(y, m - 1, d, h, min);
      // Deux passes suffisent autour d'un changement d'heure.
      const first = wall - (wallClockMs(new Date(wall), tz) - wall);
      const t = wall - (wallClockMs(new Date(first), tz) - first);
      if (!Number.isNaN(t)) return t;
    } catch {
      // Fuseau inconnu de l'appareil.
    }
  }
  return new Date(y, m - 1, d, h, min).getTime();
}

export function isQuiet(time: string, from: string, to: string): boolean {
  if (from === to) return false;
  return from < to ? time >= from && time < to : time >= from || time < to;
}

const BEFORE_TITLES = ["Hey boss, dans 10 min", "Boss, ça commence dans 10 min", "Prêt, boss ? Dans 10 min", "Petit rappel, boss : dans 10 min"];
const AFTER_TITLES = ["C'est fait, boss ?", "Alors boss, ça a marché ?", "Tu as réussi, boss ?", "Hey boss, on coche ?"];
const MIDDAY_TITLES = ["Hey boss, la suite de ta journée", "Mi-journée, boss", "Cet après-midi, boss"];
const AFTERNOON_TITLES = ["Dernière ligne droite, boss", "Hey boss, il te reste ça", "Presque fini, boss"];

/** Texte varié, mais toujours le même pour la même notif : la recalculer ne la change pas. */
function pick(texts: readonly string[], seed: string): string {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return texts[h % texts.length];
}

/** « A, B et 2 autres » */
export function listTitles(titles: string[], max = 3): string {
  if (titles.length <= 1) return titles[0] ?? "";
  const extra = titles.length - max;
  if (extra > 0) return `${titles.slice(0, max).join(", ")} et ${extra} ${extra > 1 ? "autres" : "autre"}`;
  return `${titles.slice(0, -1).join(", ")} et ${titles[titles.length - 1]}`;
}

/** La question de fin de tâche, posée à `at` (aussi pour « Plus tard »). */
export const afterNudge = (task: { id: string; title: string }, at: number): Nudge => ({
  id: afterId(task.id),
  at,
  title: pick(AFTER_TITLES, task.id),
  body: task.title,
  taskId: task.id,
});

export type NudgeInput = {
  days: AgendaDay[];
  now: number;
  tz?: string | null;
  prefs: NudgePrefs;
  snoozes: Snoozes;
  morningTime: string;
  eveningTime: string;
  /** Le serveur envoie déjà la to-do du matin et le bilan du soir à ce téléphone (jeton enregistré). */
  serverPush: boolean;
  /** Rappels des dates importantes et des anniversaires (dateNudges), dans l'ordre. */
  dates?: Nudge[];
  /** Messages à envoyer (messageNudges), dans l'ordre. Demandés un par un : ils partent même si les « Hey boss » sont coupés. */
  messages?: Nudge[];
};

/** Toutes les notifs à venir, dans l'ordre, sans dépasser la limite d'iOS. */
export function planNudges({ days, now, tz, prefs, snoozes, morningTime, eveningTime, serverPush, dates = [], messages = [] }: NudgeInput): Nudge[] {
  const own = messages.slice(0, MAX_MESSAGE_NUDGES);
  if (!prefs.on) return own;
  const today = zonedClock(new Date(now), tz).date;
  const lastTaskDay = addDaysIso(today, TASK_DAYS - 1);
  const loud = (at: number) => !isQuiet(zonedClock(new Date(at), tz).time, prefs.quietFrom, prefs.quietTo);
  /** Le soir, un seul message fait le point : celui du serveur ou le nôtre. */
  const eveningRecap = serverPush || (prefs.day && !isQuiet(eveningTime, prefs.quietFrom, prefs.quietTo));
  const out: Nudge[] = [];
  const add = (n: Nudge) => {
    if (n.at > now && loud(n.at)) out.push(n);
  };

  for (const day of days) {
    if (day.date < today) continue;
    const at = (time: string) => zonedMs(day.date, time, tz);
    // Toute la journée, ou commencé la veille : pas d'heure de début à annoncer.
    const events = day.events.filter((e) => e.time !== "00:00");
    const open: PlanTask[] = day.date <= lastTaskDay ? day.tasks.filter((t) => !t.done) : [];

    if (prefs.before) {
      events.forEach((e, i) => {
        // Deux rendez-vous peuvent porter le même nom à la même heure : l'indice les sépare.
        const id = `${NUDGE_PREFIX}before.${day.date}.${e.time}.${i}`;
        add({ id, at: at(e.time) - BEFORE_MIN * MIN, title: pick(BEFORE_TITLES, `${day.date}${e.time}${e.title}`), body: `${e.title}, à ${e.time}` });
      });
      for (const t of open) {
        add({
          id: beforeTaskId(t.id),
          at: at(t.time) - BEFORE_MIN * MIN,
          title: pick(BEFORE_TITLES, t.id),
          body: `${t.title} (${formatDuration(t.durationMin)})`,
          taskId: t.id,
        });
      }
    }

    if (prefs.after) {
      const evening = at(eveningTime);
      for (const t of open) {
        if (snoozes[t.id]) continue;
        const asked = at(t.time) + (t.durationMin + AFTER_MIN) * MIN;
        if (eveningRecap && asked >= evening) continue;
        add(afterNudge(t, asked));
      }
    }

    if (prefs.day && day.date <= lastTaskDay) {
      const items = [...events, ...open].sort((a, b) => a.time.localeCompare(b.time));
      const point = (name: string, time: string, title: string, body: string): Nudge => ({
        id: `${NUDGE_PREFIX}day.${day.date}.${name}`,
        at: at(time),
        title,
        body,
      });
      const quietEnough = (n: Nudge) => out.every((o) => Math.abs(o.at - n.at) >= DAY_GAP_MS);

      if (!serverPush) {
        const body = items.length ? listTitles(items.map((i) => `${i.time} ${i.title}`)) : "Rien de prévu. Dis-moi ce que tu veux caser.";
        const morning = point("morning", morningTime, "Hey boss, voici ta journée", body);
        // L'heure du matin est choisie dans « Ta journée » : elle passe avant les heures calmes.
        if (morning.at > now) out.push(morning);
      }
      const later = items.filter((i) => i.time >= MIDDAY).map((i) => i.title);
      if (later.length) {
        const n = point("midday", MIDDAY, pick(MIDDAY_TITLES, day.date), listTitles(later));
        if (quietEnough(n)) add(n);
      }
      // Les rendez-vous passés sont passés ; une tâche pas cochée, elle, reste à faire.
      const left = items.filter((i) => "id" in i || i.time >= AFTERNOON).map((i) => i.title);
      if (left.length && AFTERNOON < eveningTime) {
        const n = point("afternoon", AFTERNOON, pick(AFTERNOON_TITLES, day.date), listTitles(left));
        if (quietEnough(n)) add(n);
      }
      if (!serverPush && open.length) {
        add(point("evening", eveningTime, "Fin de journée, boss", `Tu as fait ça ? ${listTitles(open.map((t) => t.title))}. Coche ce qui est fait.`));
      }
    }
  }

  // « Plus tard » : la question revient à l'heure promise, même si la tâche a glissé à un autre jour.
  if (prefs.after) {
    const tasks = new Map(days.flatMap((d) => d.tasks).map((t) => [t.id, t]));
    for (const [id, at] of Object.entries(snoozes)) {
      const t = tasks.get(id);
      if (t && !t.done && at > now) out.push(afterNudge(t, at));
    }
  }

  const byTime = (a: Nudge, b: Nudge) => a.at - b.at;
  const far = dates.slice(0, MAX_DATE_NUDGES);
  return [...out.sort(byTime).slice(0, MAX_NUDGES - own.length - far.length), ...far, ...own].sort(byTime);
}
