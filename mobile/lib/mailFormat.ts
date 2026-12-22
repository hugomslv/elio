// Logique pure de l'écran Courrier : dates de livraison, statuts des colis, aperçus.

import { relativeDate } from "./relativeTime";
import type { MailDraft, Parcel, ParcelStatus } from "./types";

const DAYS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

const utc = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};

/** Jours entre aujourd'hui et la date prévue (négatif : en retard), ou null sans date. */
export function daysUntil(expected: string | null, today: string): number | null {
  if (!expected || !/^\d{4}-\d{2}-\d{2}/.test(expected)) return null;
  return Math.round((utc(expected) - utc(today)) / 86_400_000);
}

/** Quand arrive le colis : « Aujourd'hui », « Demain », « Jeu. 24 déc. », « Prévu le 2 déc. »… */
export function deliveryLabel(p: Pick<Parcel, "expectedDate" | "status">, today: string): string {
  if (p.status === "delivered") return "Livré";
  const n = daysUntil(p.expectedDate, today);
  if (n === null) return p.status === "ordered" ? "Commandé" : "En route";
  if (n === 0) return p.status === "out_for_delivery" ? "En livraison" : "Aujourd'hui";
  if (n === 1) return "Demain";
  const d = new Date(utc(p.expectedDate!));
  const day = d.getUTCDate() === 1 ? "1er" : String(d.getUTCDate());
  const date = `${day} ${MONTHS[d.getUTCMonth()]}`;
  if (n < 0) return `Prévu le ${date}`;
  if (n < 7) return `${DAYS[d.getUTCDay()].charAt(0).toUpperCase()}${DAYS[d.getUTCDay()].slice(1)} ${date}`;
  return date;
}

/** Le colis mérite d'être mis en avant (arrive aujourd'hui ou est en livraison). */
export function isDueToday(p: Pick<Parcel, "expectedDate" | "status">, today: string): boolean {
  return p.status === "out_for_delivery" || (p.status !== "delivered" && daysUntil(p.expectedDate, today) === 0);
}

const STATUS: Record<ParcelStatus, string> = {
  ordered: "Commandé",
  shipped: "Expédié",
  out_for_delivery: "En cours de livraison",
  delivered: "Livré",
};

/** Statut lisible du colis (lu par VoiceOver sur la barre d'avancement). */
export function parcelStatusLabel(status: ParcelStatus): string {
  return STATUS[status];
}

/** Étape du colis sur 4 (commandé, expédié, en livraison, livré), pour la petite barre de progression. */
export function parcelStep(status: ParcelStatus): number {
  return { ordered: 1, shipped: 2, out_for_delivery: 3, delivered: 4 }[status];
}

/** Numéro de suivi lisible : groupes de 4 caractères. */
export function formatTracking(n: string): string {
  return n.replace(/(.{4})(?=.)/g, "$1 ");
}

/** Aperçu d'un brouillon sur quelques lignes, sans lignes vides. */
export function draftPreview(body: string, maxChars = 160): string {
  const flat = body.replace(/\s*\n\s*/g, " ").replace(/\s+/g, " ").trim();
  return flat.length > maxChars ? `${flat.slice(0, maxChars - 1).trimEnd()}…` : flat;
}

/** Texte de la confirmation d'envoi. */
export function sendConfirm(d: Pick<MailDraft, "toName" | "to" | "subject">): { title: string; message: string } {
  return {
    title: `Envoyer à ${d.toName} ?`,
    message: `«\u00a0${d.subject}\u00a0» partira depuis ton Gmail vers ${d.to.replace(/^.*<([^>]+)>.*$/, "$1")}.`,
  };
}

/** Titre de section avec le nombre d'éléments. */
export function countLabel(n: number, one: string, many: string): string {
  return `${n} ${n > 1 ? many : one}`;
}

/** Titre d'un colis sur la planche : « Zalando · baskets », sinon le marchand ou le libellé. */
export function parcelHeading(p: Pick<Parcel, "merchant" | "description" | "label">): string {
  if (p.merchant && p.description) return `${p.merchant} · ${p.description}`;
  return p.merchant ?? p.label;
}

/** Ligne sous la barre d'un colis : ce qu'Elio en fait dans la to-do (colis → to-do). */
export function parcelTodoNote(p: Pick<Parcel, "expectedDate" | "status">, today: string): string {
  if (p.status === "delivered") return "Livré : touche «\u00a0Reçu\u00a0» pour le ranger.";
  const n = daysUntil(p.expectedDate, today);
  if (p.status === "out_for_delivery" || n === 0) return "Dans ta to-do d'aujourd'hui.";
  if (n === 1) return "Ajouté à ta to-do de demain.";
  if (n !== null && n < 0) return "En retard : il reste dans ta to-do jusqu'à ce que tu le reçoives.";
  return "Il rejoindra ta to-do la veille de la livraison.";
}

/** Petite ligne au-dessus du titre « Boîte » : « 2 à valider · 1 colis · 3 à voir ». */
export function mailEyebrow(counts: { drafts: number; parcels: number; important: number }): string | null {
  const parts = [
    counts.drafts ? `${counts.drafts} à valider` : null,
    counts.parcels ? `${counts.parcels} colis` : null,
    counts.important ? `${counts.important} à voir` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

/** Heure d'une réponse préparée : « 09:12 » le jour même, sinon une date relative (« hier »). */
export function draftTime(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  if (d.toDateString() === now.toDateString()) {
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
  return relativeDate(iso, now);
}

/** Icône d'un mail important selon la catégorie donnée par Elio. */
export function mailIcon(category: string | null): "cal" | "note" | "box" | "school" | "user" | "mail" {
  switch (category) {
    case "rendez-vous":
      return "cal";
    case "facture":
    case "administratif":
      return "note";
    case "commande":
    case "colis":
      return "box";
    case "ecole-travail":
      return "school";
    case "personnel":
      return "user";
    default:
      return "mail";
  }
}
