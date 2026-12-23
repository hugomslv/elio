// La to-do de l'écran Aujourd'hui (cœur de l'app) : les tâches du jour, plus les colis qui arrivent
// et les réponses de mail à valider, pour tout voir au même endroit.

import { addDaysIso } from "./agenda";
import { countLabel, daysUntil, deliveryLabel } from "./mailFormat";
import type { MailDraft, MailOverview, Parcel, PlanTask } from "./types";

export type TodoItem =
  | { kind: "task"; key: string; id: string; title: string; right: string; done: boolean }
  /** Colis : cocher = « reçu ». */
  | { kind: "parcel"; key: string; id: string; title: string; right: string; done: false }
  /** Réponse préparée par Elio : ouvre le Courrier, ne se coche pas. */
  | { kind: "draft"; key: string; id: string; title: string; right: string; done: false };

/** Un colis rejoint la to-do s'il arrive aujourd'hui ou demain, est en retard, en livraison ou livré. */
export function parcelInTodo(p: Pick<Parcel, "expectedDate" | "status">, today: string): boolean {
  if (p.status === "out_for_delivery" || p.status === "delivered") return true;
  const n = daysUntil(p.expectedDate, today);
  return n !== null && n <= 1;
}

/** Nom court d'un colis : « Colis Zalando », sinon son libellé. */
export function parcelTitle(p: Pick<Parcel, "merchant" | "label">): string {
  return p.merchant ? `Colis ${p.merchant}` : p.label;
}

/**
 * Étiquette d'une tâche reportée par le soir (ELIO-63) : « hier » si elle était prévue la veille, sinon « le 20 ».
 * null si elle n'a pas été reportée (ou que son jour d'origine n'est pas passé).
 */
export function reportedLabel(from: string | null | undefined, today: string): string | null {
  if (!from || from >= today) return null;
  if (from === addDaysIso(today, -1)) return "hier";
  const day = Number(from.slice(8, 10));
  return `le ${day === 1 ? "1er" : day}`;
}

/** Ordre : tâches à faire (par heure), colis, réponses à valider, puis ce qui est déjà coché. */
export function buildTodo(tasks: PlanTask[], parcels: Parcel[], drafts: MailDraft[], today: string): TodoItem[] {
  const byTime = (a: PlanTask, b: PlanTask) => a.time.localeCompare(b.time);
  // Une tâche reportée montre d'où elle vient à la place de son heure, comme sur la maquette.
  const task = (t: PlanTask): TodoItem => ({
    kind: "task",
    key: `t:${t.id}`,
    id: t.id,
    title: t.title,
    right: reportedLabel(t.from, today) ?? t.time,
    done: t.done,
  });
  return [
    ...tasks.filter((t) => !t.done).sort(byTime).map(task),
    ...parcels
      .filter((p) => parcelInTodo(p, today))
      .map((p): TodoItem => ({ kind: "parcel", key: `p:${p.id}`, id: p.id, title: parcelTitle(p), right: deliveryLabel(p, today), done: false })),
    ...drafts.map(
      (d): TodoItem => ({ kind: "draft", key: `d:${d.id}`, id: d.id, title: `Répondre à ${d.toName}`, right: "mail", done: false }),
    ),
    ...tasks.filter((t) => t.done).sort(byTime).map(task),
  ];
}

/** Compteur « 2 / 7 » : ce qui est coché sur tout ce qu'il y a dans la to-do. */
export function todoCount(items: TodoItem[]): { done: number; total: number; ratio: number } {
  const done = items.filter((i) => i.done).length;
  return { done, total: items.length, ratio: items.length ? done / items.length : 0 };
}

/**
 * Ligne du raccourci Courrier d'Aujourd'hui : « 2 réponses à valider · 1 colis demain ».
 * Seuls les colis de la to-do comptent ; un colis seul dit quand il arrive.
 */
export function mailSummary(gmail: boolean, mail: Pick<MailOverview, "drafts" | "parcels"> | null, today: string): string {
  if (!gmail) return "Connecte Gmail : colis et mails dans ta to-do";
  if (!mail) return "Mails et colis";
  const parcels = mail.parcels.filter((p) => parcelInTodo(p, today));
  const parts = [
    mail.drafts.length ? countLabel(mail.drafts.length, "réponse à valider", "réponses à valider") : null,
    parcels.length === 1
      ? `1 colis ${deliveryLabel(parcels[0], today).toLowerCase()}`
      : parcels.length
        ? countLabel(parcels.length, "colis", "colis")
        : null,
  ];
  return parts.filter(Boolean).join(" · ") || "Rien d'important dans tes mails";
}
