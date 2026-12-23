// Tableau de bord web (ELIO-32) : dates en français, semaine de l'agenda en colonnes, anniversaires. Logique pure, testée dans tests/tableau.test.ts.

import type { AgendaDay } from "./agenda";
import { nextBirthday } from "./memory";
import { addDays } from "./time";

const DAYS_SHORT = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const DAYS_LONG = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

/** 0 = lundi … 6 = dimanche, pour une date « AAAA-MM-JJ » (calendrier seul, sans fuseau). */
function weekday(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

/** Le lundi de la semaine d'une date. */
export function weekStart(date: string): string {
  return addDays(date, -weekday(date));
}

/** « Lun 21 » (court) ou « Lundi 21 déc. » (long). */
export function dayLabel(date: string, long = false): string {
  const [, m, d] = date.split("-").map(Number);
  return long ? `${DAYS_LONG[weekday(date)]} ${d} ${MONTHS[m - 1]}` : `${DAYS_SHORT[weekday(date)]} ${d}`;
}

/** « 21 – 27 déc. », ou « 29 déc. – 4 janv. » quand la semaine change de mois. */
export function weekRange(start: string): string {
  const end = addDays(start, 6);
  const [, m1, d1] = start.split("-").map(Number);
  const [, m2, d2] = end.split("-").map(Number);
  return m1 === m2 ? `${d1} – ${d2} ${MONTHS[m2 - 1]}` : `${d1} ${MONTHS[m1 - 1]} – ${d2} ${MONTHS[m2 - 1]}`;
}

/** school = cours (violet) ; task = tâche d'Elio (cyan) ; event = rendez-vous (neutre). */
export type WeekItem = {
  key: string;
  time: string;
  end: string | null;
  title: string;
  tone: "school" | "task" | "event";
  done: boolean;
};

export type WeekColumn = { date: string; label: string; isToday: boolean; items: WeekItem[]; tasks: number; done: number };

/** Une colonne par jour : rendez-vous, cours et tâches mêlés, dans l'ordre de l'heure (les rendez-vous d'abord à égalité). */
export function weekColumns(days: AgendaDay[], today: string): WeekColumn[] {
  return days.map((day) => {
    const events: WeekItem[] = day.events.map((e, i) => ({
      key: `e${i}`,
      time: e.time,
      end: e.end,
      title: e.title,
      tone: e.kind === "school" ? "school" : "event",
      done: false,
    }));
    const tasks: WeekItem[] = day.tasks.map((t) => ({ key: t.id, time: t.time, end: null, title: t.title, tone: "task", done: t.done }));
    return {
      date: day.date,
      label: dayLabel(day.date),
      isToday: day.date === today,
      items: [...events, ...tasks].sort((a, b) => a.time.localeCompare(b.time)),
      tasks: tasks.length,
      done: tasks.filter((t) => t.done).length,
    };
  });
}

/** Lit `?semaine=AAAA-MM-JJ` (n'importe quel jour de la semaine voulue) ; sinon, ou si la date est invalide, la semaine du jour. */
export function weekFromParam(raw: string | string[] | undefined, today: string): string {
  const value = typeof raw === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw) && addDays(raw, 0) === raw ? raw : today;
  return weekStart(value);
}

/** « 23 déc. » */
export function shortDate(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

/** « 14 mars · 22 ans dans 81 jours », « 23 déc. · aujourd'hui » ; null si la date est absente ou illisible. */
export function birthdayLabel(birthday: string | null, today: string): string | null {
  const next = nextBirthday(birthday, today);
  if (!next) return null;
  const days = Math.round((Date.parse(`${next.date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  const when = days === 0 ? "aujourd'hui" : days === 1 ? "demain" : `dans ${days} jours`;
  return `${shortDate(next.date)} · ${next.age === null ? "" : `${next.age} ans `}${when}`;
}
