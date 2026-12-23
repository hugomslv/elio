// Projets sur plusieurs jours (vacances, week-end), souvent pas encore sûrs (ELIO-58). Pur : aucun réseau.

import type { Busy } from "./planner";
import { addDays, localToMs } from "./time";

export type PlanStatus = "maybe" | "confirmed" | "cancelled";

/** Une dépense prévue, en CHF, par personne et pour tout le séjour : fourchette basse et haute. */
export type BudgetItem = { label: string; low: number; high: number };

/** `saving` : combien mettre de côté d'ici au départ, calculé quand le budget ou les dates changent. */
export type Budget = { items: BudgetItem[]; saving: string | null };

export type PlanRow = {
  id: string;
  title: string;
  status: PlanStatus;
  /** « AAAA-MM-JJ », bornes incluses ; null : dates pas encore connues. */
  starts_on: string | null;
  ends_on: string | null;
  place: string | null;
  people: string[];
  budget: Budget | null;
  note_id: string | null;
};

/** Au-delà, ce n'est plus un séjour : bloquer autant de jours empêcherait Elio de planifier. */
export const MAX_PLAN_DAYS = 62;

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

const parts = (date: string) => date.split("-").map(Number);
const dayNumber = (d: number) => (d === 1 ? "1er" : String(d));

export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** « du 1er au 5 mars 2027 », « le 6 mars 2027 », « du 28 février au 5 mars 2027 ». */
export function planDates(start: string, end: string): string {
  const [y1, m1, d1] = parts(start);
  const [y2, m2, d2] = parts(end);
  const last = `${dayNumber(d2)} ${MONTHS[m2 - 1]} ${y2}`;
  if (start === end) return `le ${last}`;
  if (y1 !== y2) return `du ${dayNumber(d1)} ${MONTHS[m1 - 1]} ${y1} au ${last}`;
  return m1 === m2 ? `du ${dayNumber(d1)} au ${last}` : `du ${dayNumber(d1)} ${MONTHS[m1 - 1]} au ${last}`;
}

export const datesOf = (p: Pick<PlanRow, "starts_on" | "ends_on">) => (p.starts_on && p.ends_on ? planDates(p.starts_on, p.ends_on) : null);

/** Les jours d'un projet daté, comme un créneau occupé : le planificateur les évite. Null sans dates ou s'il est annulé. */
export function planBusy(p: PlanRow): Busy | null {
  if (p.status === "cancelled" || !p.starts_on || !p.ends_on) return null;
  return {
    id: `plan:${p.id}`,
    title: p.status === "maybe" ? `${p.title} (pas encore sûr)` : p.title,
    kind: "plan",
    start: localToMs(p.starts_on, "00:00"),
    end: localToMs(addDays(p.ends_on, 1), "00:00"),
  };
}

/** Montants lisibles venus de l'IA : positifs, dans l'ordre, arrondis au franc. */
export function cleanBudget(items: BudgetItem[]): BudgetItem[] {
  return items
    .filter((i) => i.label.trim() && Number.isFinite(i.low) && Number.isFinite(i.high) && i.low >= 0 && i.high >= 0)
    .map((i) => ({ label: i.label.trim(), low: Math.round(Math.min(i.low, i.high)), high: Math.round(Math.max(i.low, i.high)) }));
}

export const budgetTotal = (items: BudgetItem[]) =>
  items.reduce((t, i) => ({ low: t.low + i.low, high: t.high + i.high }), { low: 0, high: 0 });

const chf = (r: { low: number; high: number }) => (r.low === r.high ? `${r.low} CHF` : `${r.low} à ${r.high} CHF`);

/** Combien mettre de côté d'ici au départ, en comptant large (le haut de la fourchette), arrondi à 5 CHF. */
export function savingAdvice(items: BudgetItem[], today: string, start: string | null): string | null {
  const { high } = budgetTotal(items);
  if (!start || !high) return null;
  const days = daysBetween(today, start);
  if (days < 7) return null;
  const monthly = days >= 60;
  const each = Math.ceil(high / Math.floor(days / (monthly ? 30 : 7)) / 5) * 5;
  return `environ ${each} CHF par ${monthly ? "mois" : "semaine"} d'ici au départ`;
}

/** Budget en une phrase, pour la réponse. */
export function budgetLine(b: Budget): string {
  return `Compte ${chf(budgetTotal(b.items))} par personne${b.saving ? `, soit ${b.saving} pour être large` : ""}. C'est une estimation, je n'ai pas vérifié les prix en ligne.`;
}

const STATUS_LABEL: Record<PlanStatus, string> = { maybe: "pas encore sûr", confirmed: "confirmé", cancelled: "annulé" };

/** Le bloc qu'Elio tient à jour dans la note du projet. Même projet, même texte : c'est ainsi qu'il le retrouve. */
export function planNoteBlock(p: PlanRow): string {
  const lines = [
    `Statut : ${STATUS_LABEL[p.status]}`,
    `Dates : ${datesOf(p) ?? "à choisir"}`,
    ...(p.place ? [`Lieu : ${p.place}`] : []),
    ...(p.people.length ? [`Avec : ${p.people.map((n) => `[[${n}]]`).join(", ")}`] : []),
  ];
  if (p.budget?.items.length) {
    lines.push(
      "",
      `Budget par personne : ${chf(budgetTotal(p.budget.items))}`,
      ...p.budget.items.map((i) => `- ${i.label} : ${chf(i)}`),
      ...(p.budget.saving ? [`À mettre de côté : ${p.budget.saving}`] : []),
      "Estimation d'Elio, prix non vérifiés en ligne.",
    );
  }
  return lines.join("\n");
}

/** Remplace l'ancien bloc et garde ce que l'utilisateur a écrit ; s'il a réécrit le bloc, le nouveau va à la suite. */
export function mergeNote(text: string, before: PlanRow, after: PlanRow): string {
  const old = planNoteBlock(before);
  const next = planNoteBlock(after);
  const at = text.indexOf(old);
  if (at >= 0) return text.slice(0, at) + next + text.slice(at + old.length);
  return text.trim() ? `${text.trimEnd()}\n\n${next}` : next;
}
