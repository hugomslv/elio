// Messages à envoyer préparés par Elio (ELIO-62) : quand, et quelle version du texte. Logique pure.
// Elio n'envoie jamais rien : le téléphone prévient à l'heure dite et ouvre WhatsApp avec le texte prêt.

import { addDays } from "./time";

export type PlannedMessage = {
  id: string;
  to_name: string;
  /** 1 = lundi … 7 = dimanche ; vide : une seule fois, à `on_date`. */
  weekdays: number[];
  on_date: string | null;
  /** « HH:MM », heure locale du compte. */
  at_time: string;
  /** Versions du même message, utilisées à tour de rôle. */
  texts: string[];
};

export type PlannedDraft = Omit<PlannedMessage, "id">;

export const MAX_TEXTS = 8;
export const MAX_TEXT_CHARS = 1000;
/** Sans heure donnée. */
export const DEFAULT_TIME = "18:00";
/** Le téléphone pose ses notifs jusque-là, même si l'app n'est pas rouverte. */
export const UPCOMING_DAYS = 28;

const DAY_NAMES = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

const daysSinceEpoch = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
/** Le 1er janvier 1970 était un jeudi. */
const weekdayOf = (date: string) => ((daysSinceEpoch(date) + 3) % 7) + 1;
/** Numéro de la semaine (du lundi au dimanche) depuis 1970. */
const weekOf = (date: string) => Math.floor((daysSinceEpoch(date) + 3) / 7);

/** Le texte du jour : la version suivante à chaque envoi, la même si on redemande pour le même jour. */
export function textFor(m: Pick<PlannedMessage, "weekdays" | "texts">, date: string): string {
  const turn = m.weekdays.length ? weekOf(date) * m.weekdays.length + m.weekdays.indexOf(weekdayOf(date)) : 0;
  return m.texts[turn % m.texts.length];
}

export type Upcoming = { date: string; text: string };

/** Les prochains envois, à partir de maintenant (jour et heure locaux). */
export function upcoming(m: PlannedDraft, now: { date: string; time: string }, days = UPCOMING_DAYS): Upcoming[] {
  const ahead = (date: string) => date > now.date || (date === now.date && m.at_time > now.time);
  if (!m.weekdays.length) return m.on_date && ahead(m.on_date) ? [{ date: m.on_date, text: m.texts[0] }] : [];
  return Array.from({ length: days + 1 }, (_, i) => addDays(now.date, i))
    .filter((date) => m.weekdays.includes(weekdayOf(date)) && ahead(date))
    .map((date) => ({ date, text: textFor(m, date) }));
}

const frTime = (time: string) => `${Number(time.slice(0, 2))} h${time.endsWith(":00") ? "" : ` ${time.slice(3)}`}`;

/** « tous les mercredis à 18 h », « le 24.12 à 9 h 30 » */
export function whenLabel(m: Pick<PlannedMessage, "weekdays" | "on_date" | "at_time">): string {
  if (!m.weekdays.length) return `le ${(m.on_date ?? "").split("-").reverse().slice(0, 2).join(".")} à ${frTime(m.at_time)}`;
  if (m.weekdays.length === 7) return `tous les jours à ${frTime(m.at_time)}`;
  const names = m.weekdays.map((d) => `${DAY_NAMES[d - 1]}s`);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} et ${names[names.length - 1]}` : names[0];
  return `tous les ${list} à ${frTime(m.at_time)}`;
}

/** Ce que Claude a compris, nettoyé. `error` : phrase à dire à l'utilisateur. */
export function cleanPlan(
  a: { name: string; weekdays: number[]; date: string | null; time: string | null; texts: string[] },
  now: { date: string; time: string },
  isDate: (date: string | null) => string | null,
): PlannedDraft | { error: string } {
  const to_name = a.name.trim().slice(0, 80);
  if (!to_name) return { error: "À qui veux-tu écrire ?" };
  const texts = [...new Set(a.texts.map((t) => t.trim().slice(0, MAX_TEXT_CHARS)).filter(Boolean))].slice(0, MAX_TEXTS);
  if (!texts.length) return { error: `Qu'est-ce que tu veux dire à ${to_name} ?` };
  const at_time = a.time && /^([01]\d|2[0-3]):[0-5]\d$/.test(a.time) ? a.time : DEFAULT_TIME;
  const weekdays = [...new Set(a.weekdays.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7))].sort((x, y) => x - y);
  const on_date = weekdays.length ? null : isDate(a.date);
  if (!weekdays.length && !on_date) return { error: `Quel jour veux-tu écrire à ${to_name} ?` };
  const draft = { to_name, weekdays, on_date, at_time, texts: weekdays.length ? texts : texts.slice(0, 1) };
  if (!upcoming(draft, now).length) return { error: `${whenLabel(draft)}, c'est déjà passé : redis-moi quand écrire à ${to_name}.`.replace(/^l/, "L") };
  return draft;
}
