// La série de jours tenus (ELIO-42) : logique pure, sans base ni réseau.
//
// Règles :
// - jour tenu : au moins une tâche cochée. Journée parfaite : plus rien ne restait à faire ;
// - jour de repos, ou jour sans tâche laissée en plan : neutre, il n'avance ni ne casse rien ;
// - jour avec des tâches non faites et aucune cochée : un joker est posé tout seul s'il en reste ;
//   sinon la série s'arrête. Le record et le total de jours tenus ne baissent jamais ;
// - 7 jours tenus d'affilée = une orbite bouclée = un joker regagné (2 au maximum).

import { addDays } from "./time";

export const MAX_JOKERS = 2;
export const ORBIT = 7;

export type DayStatus = "held" | "perfect" | "joker" | "missed";

export type StreakInput = {
  /** Jour local de l'utilisateur, "AAAA-MM-JJ". */
  today: string;
  /** Jours où au moins une tâche a été cochée. */
  done: Iterable<string>;
  /** Jours finis avec des tâches non faites ; la valeur dit si c'était un jour de repos. */
  leftover: ReadonlyMap<string, boolean>;
  /** Il reste des tâches à faire aujourd'hui. */
  openToday: boolean;
  /** Premier jour pas encore jugé : la veille jusqu'à 4 h du matin, sinon aujourd'hui (par défaut). */
  graceDay?: string;
};

export type Streak = {
  today: string;
  current: number;
  best: number;
  /** Jours tenus depuis le début : fait évoluer Elio, ne baisse jamais. */
  total: number;
  jokers: number;
  maxJokers: number;
  heldToday: boolean;
  perfectToday: boolean;
  /** Le bilan du soir a déjà déplacé les tâches d'aujourd'hui et rien n'est coché : la série est en jeu. */
  leftoverToday: boolean;
  /** Dernière série terminée, tant qu'une nouvelle n'a pas commencé. */
  broken: { length: number; day: string } | null;
  /** Jours du mois en cours qui ne sont pas neutres. */
  days: Record<string, DayStatus>;
};

export function computeStreak({ today, done, leftover, openToday, graceDay = today }: StreakInput): Streak {
  // Les dates « AAAA-MM-JJ » se comparent comme du texte. Un jour futur (changement de fuseau) est ignoré.
  const held = new Set([...done].filter((d) => d <= today));
  const month = today.slice(0, 7);
  const days: Record<string, DayStatus> = {};
  const mark = (day: string, status: DayStatus) => {
    if (day.startsWith(month)) days[day] = status;
  };
  let current = 0;
  let best = 0;
  let total = 0;
  let jokers = MAX_JOKERS;
  let broken: Streak["broken"] = null;
  const perfect = (day: string) => !leftover.has(day) && !(day === today && openToday);

  const first = [...held].sort()[0] ?? today;
  for (let day = first; day <= today; day = addDays(day, 1)) {
    if (held.has(day)) {
      current++;
      total++;
      best = Math.max(best, current);
      broken = null;
      if (current % ORBIT === 0) jokers = Math.min(MAX_JOKERS, jokers + 1);
      mark(day, perfect(day) ? "perfect" : "held");
      continue;
    }
    // La journée n'est pas finie (la veille peut encore être tenue avant 4 h) ; un jour de repos ou sans tâche en plan est neutre.
    if (day >= graceDay || leftover.get(day) !== false) continue;
    if (current > 0 && jokers > 0) {
      jokers--;
      mark(day, "joker");
      continue;
    }
    mark(day, "missed");
    if (current > 0) {
      broken = { length: current, day };
      current = 0;
      jokers = MAX_JOKERS; // une nouvelle série repart avec ses jokers
    }
  }

  const heldToday = held.has(today);
  return {
    today,
    current,
    best,
    total,
    jokers,
    maxJokers: MAX_JOKERS,
    heldToday,
    perfectToday: heldToday && perfect(today),
    leftoverToday: !heldToday && leftover.get(today) === false,
    broken,
    days,
  };
}

/** Jour de la semaine ISO : 1 = lundi … 7 = dimanche. */
export function isoWeekday(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay() || 7;
}
