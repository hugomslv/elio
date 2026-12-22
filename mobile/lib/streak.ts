// La série côté app (ELIO-42) : orbite, formes d'Elio, calendrier du mois et phrases. Logique pure.
// Le calcul des jours tenus et des jokers est fait par le serveur (server/lib/streak-core.ts).

import type { DayStatus, PlanTask, Streak } from "./types";

/** Une orbite : 7 jours tenus d'affilée, un joker regagné. */
export const ORBIT = 7;

export type FormLevel = 1 | 2 | 3 | 4 | 5;
export type Form = { level: FormLevel; name: string; from: number };

/** Les formes d'Elio, selon le total de jours tenus. */
export const FORMS: readonly Form[] = [
  { level: 1, name: "Étincelle", from: 1 },
  { level: 2, name: "Orbite", from: 7 },
  { level: 3, name: "Lune", from: 30 },
  { level: 4, name: "Système", from: 100 },
  { level: 5, name: "Galaxie", from: 365 },
];

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
export const daysLabel = (n: number) => plural(n, "jour", "jours");

/** Forme actuelle, la suivante et l'avancement vers elle (0 à 1). Avant le premier jour, c'est déjà une Étincelle. */
export function formProgress(total: number): { form: Form; next: Form | null; left: number; ratio: number } {
  const form = [...FORMS].reverse().find((f) => total >= f.from) ?? FORMS[0];
  const next = FORMS.find((f) => f.from > Math.max(total, form.from)) ?? null;
  if (!next) return { form, next, left: 0, ratio: 1 };
  return { form, next, left: next.from - total, ratio: total / next.from };
}

/** Segments pleins de l'orbite, de 0 à 7 : elle reste pleine le jour où elle se boucle. */
export function orbitFill(current: number): number {
  return current > 0 ? ((current - 1) % ORBIT) + 1 : 0;
}

/** Jours qui manquent pour boucler l'orbite en cours (de 1 à 7). */
export const orbitLeft = (current: number) => ORBIT - (current % ORBIT);

/** La phrase sous le compteur, sur Aujourd'hui. */
export function streakHint(s: Streak, openTasks: number): string {
  if (s.perfectToday) return "Journée parfaite. Tout est coché.";
  if (s.heldToday) return "Jour tenu. Le reste, c'est du bonus.";
  if (openTasks) return "Coche une tâche et ton jour est tenu.";
  if (s.leftoverToday && s.current) return "Encore une tâche avant de dormir et ta série continue.";
  return s.current ? "Rien à cocher : ta série ne bouge pas." : "Ta série commence à ta première tâche cochée.";
}

/** La phrase de la carte Joker. */
export function jokerHint(s: Streak): string {
  const rule = "Un jour sans rien cocher ? Elio pose un joker tout seul.";
  if (s.jokers >= s.maxJokers) return `${rule} Tu les as tous.`;
  return `${rule} Tu en regagnes un dans ${daysLabel(orbitLeft(s.current))}.`;
}

export type Celebration = { kind: "held" | "perfect"; streak: Streak };

/** Ce qu'il faut fêter après avoir coché une tâche : une journée parfaite passe avant un jour tenu. */
export function celebrationFor(before: Streak | null, after: Streak): Celebration["kind"] | null {
  // Sans état connu (premier chargement raté), on ne sait pas ce qui vient de changer.
  if (!before) return null;
  // Un état de la veille : la journée commençait à zéro.
  const sameDay = before.today === after.today;
  if (after.perfectToday && !(sameDay && before.perfectToday)) return "perfect";
  if (after.heldToday && !(sameDay && before.heldToday)) return "held";
  return null;
}

/** Clé AsyncStorage : fêtes déjà montrées, « jour:sorte ». */
export const CELEBRATED_KEY = "elio.streak.celebrated";

/** Titre et phrase de la fête. */
export function celebrationText({ kind, streak }: Celebration): { eyebrow: string; title: string; body: string } {
  const line = streak.current > 1 ? `${daysLabel(streak.current)} d'affilée` : "C'est parti !";
  const left = orbitLeft(streak.current);
  const gain = streak.jokers < streak.maxJokers ? " et récupérer un joker" : "";
  const orbit =
    streak.current % ORBIT === 0 ? "Orbite bouclée. Bravo !" : `Plus que ${daysLabel(left)} pour boucler ton orbite${gain}.`;
  return kind === "perfect"
    ? { eyebrow: "Journée parfaite", title: "Tout est coché", body: `${streak.current > 1 ? `${line}. ` : ""}Ce jour sera plein dans ton calendrier.` }
    : { eyebrow: "Jour tenu", title: line, body: orbit };
}

export type MonthCell = { day: number; status: DayStatus | null; today: boolean } | null;

/** Le mois en cours, du lundi au dimanche ; null pour les cases avant le 1er. */
export function monthCells(today: string, days: Record<string, DayStatus>): MonthCell[] {
  const [y, m] = today.split("-").map(Number);
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: MonthCell[] = Array.from({ length: lead }, () => null);
  for (let day = 1; day <= count; day++) {
    const iso = `${today.slice(0, 8)}${String(day).padStart(2, "0")}`;
    cells.push({ day, status: days[iso] ?? null, today: iso === today });
  }
  return cells;
}

const MONTHS = [
  "Janvier", "Février", "Mars", "Avril", "Mai", "Juin",
  "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre",
];
export const monthName = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1];

/** Ajoute ou retire un jour de repos. Le dernier jour actif ne peut pas être retiré : null. */
export function toggleRestDay(rest: number[], day: number): number[] | null {
  const next = rest.includes(day) ? rest.filter((d) => d !== day) : [...rest, day].sort((a, b) => a - b);
  return next.length > 6 ? null : next;
}

/** La tâche la plus courte à faire, pour repartir en douceur. */
export function easiestTask(tasks: PlanTask[]): PlanTask | null {
  return tasks.filter((t) => !t.done).reduce<PlanTask | null>((a, t) => (a && a.durationMin <= t.durationMin ? a : t), null);
}

/** Une série d'un seul jour qui s'arrête ne mérite pas un écran. */
export const RESTART_MIN = 2;
/** Clé AsyncStorage : jour de la dernière série arrêtée déjà annoncée. */
export const RESTART_SEEN_KEY = "elio.streak.restartSeen";
export function shouldOfferRestart(s: Streak | null, seen: string | null): boolean {
  return !!s?.broken && s.broken.length >= RESTART_MIN && s.broken.day !== seen;
}
