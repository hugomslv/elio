// Logique pure de la mascotte Elio (sans React Native) : humeur selon l'état, niveau du micro,
// direction du regard. Les fonctions marquées 'worklet' tournent aussi sur le fil d'animation (Reanimated).

export type Mood = "repos" | "ecoute" | "reflechit" | "content" | "dort";

/** Un regard : x vers la droite, y vers le bas, toujours dans le disque unité. */
export type Gaze = { x: number; y: number };

/** Durée pendant laquelle Elio reste content après une réponse. */
export const CONTENT_MS = 3500;
/** Sans activité pendant ce temps, Elio s'endort. */
export const IDLE_MS = 90_000;

/** La nuit, de 23 h à 6 h, Elio dort (sauf si on lui parle). */
export function isNight(hour: number): boolean {
  return hour >= 23 || hour < 6;
}

/**
 * Humeur de l'écran Parler. Par ordre de priorité : il réfléchit pendant l'appel à l'API, il écoute
 * pendant qu'on lui parle, il est content juste après sa réponse, il dort la nuit ou après une longue
 * pause, sinon il est au repos.
 */
export function pickMood(s: {
  listening: boolean;
  thinking: boolean;
  /** Horodatage de la dernière réponse d'Elio (ms), null s'il n'a rien dit. */
  lastReplyAt: number | null;
  /** Horodatage de la dernière action de l'utilisateur (ms). */
  lastActivityAt: number;
  now: number;
  /** Heure locale (0 à 23). */
  hour: number;
}): Mood {
  if (s.thinking) return "reflechit";
  if (s.listening) return "ecoute";
  if (s.lastReplyAt !== null && s.now - s.lastReplyAt >= 0 && s.now - s.lastReplyAt < CONTENT_MS) return "content";
  if (isNight(s.hour) || s.now - s.lastActivityAt >= IDLE_MS) return "dort";
  return "repos";
}

/** Bornes du micro en dBFS : en dessous, le silence ; au-dessus, une voix forte. */
const DB_FLOOR = -55;
const DB_CEIL = -12;

/** Niveau du micro (metering iOS en dBFS, de -160 à 0) ramené entre 0 et 1, plus sensible aux voix douces. */
export function meteringToLevel(db: number | null | undefined): number {
  if (db === null || db === undefined || !Number.isFinite(db)) return 0;
  const t = (db - DB_FLOOR) / (DB_CEIL - DB_FLOOR);
  const clamped = Math.min(1, Math.max(0, t));
  return Math.sqrt(clamped);
}

/**
 * Lisse le niveau sonore image par image : il monte vite (attaque) et redescend doucement (relâche),
 * pour un halo qui suit la voix sans clignoter. `dtMs` : temps écoulé depuis l'image précédente.
 */
export function smoothLevel(prev: number, target: number, dtMs: number): number {
  "worklet";
  const tau = target > prev ? 70 : 320;
  const k = 1 - Math.exp(-Math.max(0, dtMs) / tau);
  const next = prev + (target - prev) * k;
  return Math.min(1, Math.max(0, next));
}

/** Ramène un regard dans le disque unité (les yeux ne sortent jamais du visage). */
export function clampGaze(x: number, y: number): Gaze {
  "worklet";
  const fx = Number.isFinite(x) ? x : 0;
  const fy = Number.isFinite(y) ? y : 0;
  const len = Math.hypot(fx, fy);
  if (len <= 1) return { x: fx, y: fy };
  return { x: fx / len, y: fy / len };
}

/**
 * Regard vers un point situé à (dx, dy) du centre de la mascotte, en points d'écran.
 * Il s'oriente vers le point et s'ouvre progressivement jusqu'à `reach` points de distance.
 */
export function gazeToward(dx: number, dy: number, reach: number): Gaze {
  "worklet";
  const dist = Math.hypot(dx, dy);
  if (dist < 1 || reach <= 0) return { x: 0, y: 0 };
  const strength = Math.min(1, dist / reach);
  return { x: (dx / dist) * strength, y: (dy / dist) * strength };
}

/** Inclinaison du téléphone (radians) qui donne un regard plein. */
const TILT_FULL = 0.35;

/**
 * Regard dû à l'inclinaison : écart entre la position actuelle et une position de repos qui suit
 * lentement le téléphone. Les yeux glissent du côté où on penche, puis reviennent au centre si on
 * ne bouge plus. Renvoie aussi la nouvelle position de repos.
 */
export function tiltGaze(
  base: { pitch: number; roll: number } | null,
  sample: { pitch: number; roll: number },
  follow = 0.03,
): { base: { pitch: number; roll: number }; gaze: Gaze } {
  "worklet";
  const b = base ?? sample;
  const next = { pitch: b.pitch + (sample.pitch - b.pitch) * follow, roll: b.roll + (sample.roll - b.roll) * follow };
  const gaze = clampGaze((sample.roll - next.roll) / TILT_FULL, (sample.pitch - next.pitch) / TILT_FULL);
  return { base: next, gaze };
}

/** Le doigt prime sur l'inclinaison, qui s'y ajoute à moitié ; le tout reste borné. */
export function combineGaze(touch: Gaze | null, tilt: Gaze, glance: Gaze): Gaze {
  "worklet";
  if (touch) return clampGaze(touch.x + tilt.x * 0.5, touch.y + tilt.y * 0.5);
  return clampGaze(tilt.x + glance.x, tilt.y + glance.y);
}

/** Délai avant le prochain clignement (ms), à partir d'un tirage entre 0 et 1 : entre 2,4 et 6 s. */
export function nextBlinkDelay(r: number): number {
  const u = Math.min(1, Math.max(0, r));
  return Math.round(2400 + u * 3600);
}
