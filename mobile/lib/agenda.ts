// Logique pure de l'écran Agenda : semaines, en-têtes de jours et placement des blocs dans la grille.

import type { DayPlan, PlanEvent, PlanTask } from "./types";

/** GET /api/agenda : un objet par jour, même forme que la journée de /api/tasks. */
export type AgendaDay = { date: string; events: PlanEvent[]; tasks: PlanTask[]; plans?: DayPlan[] };
/** `unavailableFeeds` : liens iCal qui n'ont pas répondu (ELIO-52 ; absent d'un ancien serveur). */
export type Agenda = { googleConnected: boolean; unavailableFeeds?: string[]; days: AgendaDay[] };

const LETTERS = ["D", "L", "M", "M", "J", "V", "S"];
const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

const utc = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function addDaysIso(date: string, n: number): string {
  const d = utc(date);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}

/** Le lundi de la semaine d'une date. */
export function mondayOf(date: string): string {
  const day = utc(date).getUTCDay();
  return addDaysIso(date, day === 0 ? -6 : 1 - day);
}

/** Numéro de semaine ISO 8601 (la semaine 1 contient le premier jeudi de l'année). */
export function isoWeek(date: string): number {
  const d = utc(date);
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.ceil(((d.getTime() - yearStart) / 86_400_000 + 1) / 7);
}

/** « 11 — 17 janv. », ou « 28 déc. — 3 janv. » à cheval sur deux mois. */
export function weekLabel(monday: string): string {
  const a = utc(monday);
  const b = utc(addDaysIso(monday, 6));
  if (a.getUTCMonth() === b.getUTCMonth()) return `${a.getUTCDate()} — ${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]}`;
  return `${a.getUTCDate()} ${MONTHS[a.getUTCMonth()]} — ${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]}`;
}

/** En-tête d'une colonne : « L » et 11. */
export function dayHeader(date: string): { letter: string; day: number } {
  const d = utc(date);
  return { letter: LETTERS[d.getUTCDay()], day: d.getUTCDate() };
}

/** « Lun. 11 janv. » pour la vue jour. */
export function shortDay(date: string): string {
  const d = utc(date);
  const names = ["Dim.", "Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam."];
  return `${names[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** Heure "HH:MM" en heures décimales. */
export function toHours(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h + m / 60;
}

/** Fin d'une tâche en heures décimales. */
const taskEnd = (t: PlanTask) => toHours(t.time) + t.durationMin / 60;

/**
 * Plage d'heures affichée par la grille : 8 h – 22 h par défaut, élargie (à l'heure pleine)
 * pour que tout ce qui est prévu tienne dedans.
 */
export function hourWindow(days: AgendaDay[], from = 8, to = 22): { from: number; to: number } {
  let lo = from;
  let hi = to;
  for (const d of days) {
    for (const e of d.events) {
      lo = Math.min(lo, Math.floor(toHours(e.time)));
      hi = Math.max(hi, Math.ceil(e.end === "24:00" ? 24 : toHours(e.end) || 24));
    }
    for (const t of d.tasks) {
      lo = Math.min(lo, Math.floor(toHours(t.time)));
      hi = Math.max(hi, Math.min(24, Math.ceil(taskEnd(t))));
    }
  }
  return { from: lo, to: hi };
}

/** Position verticale d'un bloc dans la grille (en points), avec une hauteur minimale lisible. */
export function blockFrame(
  start: string,
  endHours: number,
  window: { from: number; to: number },
  hourHeight: number,
  minHeight = 18,
): { top: number; height: number } {
  const s = Math.max(toHours(start), window.from);
  const e = Math.min(endHours <= toHours(start) ? 24 : endHours, window.to);
  return { top: (s - window.from) * hourHeight, height: Math.max((e - s) * hourHeight, minHeight) };
}

/** Hauteur d'une ligne de texte dans un bloc de la semaine. */
export const BLOCK_LINE = 11;

/**
 * Titre d'un bloc de la semaine : nombre de lignes entières qui tiennent, et marge au-dessus. Un bloc trop court pour la
 * marge normale centre sa seule ligne au lieu de la couper. `height` : hauteur du bloc, bordures (1 + 1) comprises.
 */
export function blockText(height: number, margin = 4): { lines: number; padding: number } {
  const inner = height - 2;
  const lines = Math.floor((inner - 2 * margin) / BLOCK_LINE);
  return lines >= 1 ? { lines, padding: margin } : { lines: 1, padding: Math.max(0, (inner - BLOCK_LINE) / 2) };
}

/** Fin d'un élément de l'agenda en heures décimales (« 24:00 » pour ce qui finit à minuit). */
export function endHours(item: PlanEvent | PlanTask): number {
  return "end" in item ? (item.end === "24:00" ? 24 : toHours(item.end)) : taskEnd(item);
}

/**
 * Range côte à côte les blocs qui se chevauchent : chaque bloc reçoit sa colonne (`lane`) et le nombre
 * de colonnes de son groupe (`lanes`). Les blocs qui ne chevauchent rien gardent toute la largeur.
 */
export function assignLanes<T extends { start: number; end: number }>(items: T[]): (T & { lane: number; lanes: number })[] {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: (T & { lane: number; lanes: number })[] = [];
  let group: (T & { lane: number; lanes: number })[] = [];
  let groupEnd = -Infinity;
  const close = () => {
    const n = Math.max(0, ...group.map((g) => g.lane + 1));
    for (const g of group) g.lanes = n;
    out.push(...group);
    group = [];
  };
  for (const item of sorted) {
    if (item.start >= groupEnd) {
      close();
      groupEnd = -Infinity;
    }
    const used = new Set(group.filter((g) => g.end > item.start).map((g) => g.lane));
    let lane = 0;
    while (used.has(lane)) lane++;
    group.push({ ...item, lane, lanes: 1 });
    groupEnd = Math.max(groupEnd, item.end);
  }
  close();
  return out;
}

/** « Synchronisé avec Google, Apple et HyperPlanning » ; null si rien n'est relié. */
export function syncLabel(sources: string[]): string | null {
  if (!sources.length) return null;
  const list = sources.length === 1 ? sources[0] : `${sources.slice(0, -1).join(", ")} et ${sources[sources.length - 1]}`;
  return `Synchronisé avec ${list}`;
}

/** Un projet sur la semaine affichée : première et dernière colonne qu'il couvre (0 = lundi). */
export type PlanBar = DayPlan & { from: number; to: number };

export function planBars(days: AgendaDay[]): PlanBar[] {
  const bars = new Map<string, PlanBar>();
  days.forEach((d, i) => {
    for (const plan of d.plans ?? []) {
      const bar = bars.get(plan.id);
      if (bar) bar.to = i;
      else bars.set(plan.id, { ...plan, from: i, to: i });
    }
  });
  return [...bars.values()];
}

type ElioReply = { id: string; from: string; saved?: { kind: string }[] };

/**
 * Mot d'Elio à montrer sous la grille : sa dernière réponse, si elle a rangé un rendez-vous ou une tâche
 * et n'a pas déjà été validée d'un « Parfait » (`seen`). Sinon null.
 */
export function agendaChange<M extends ElioReply>(messages: readonly M[], seen: string | null): M | null {
  const last = [...messages].reverse().find((m) => m.from === "elio");
  if (!last || last.id === seen) return null;
  return last.saved?.some((x) => x.kind === "event" || x.kind === "task") ? last : null;
}
