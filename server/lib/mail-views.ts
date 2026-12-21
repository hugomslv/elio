// Ce que les apps voient du courrier (GET /api/mail, /api/parcels) et validation des corps de requête.

import { z } from "zod";
import { senderName } from "./mail-core";
import { CARRIER_NAMES, parcelLabel, trackingUrl, type ParcelRow } from "./parcels-core";
import { addDays } from "./time";

export type ParcelDbRow = ParcelRow & { updated_at: string; created_at: string };

export function parcelView(p: ParcelDbRow) {
  return {
    id: p.id,
    label: parcelLabel(p),
    merchant: p.merchant,
    carrier: p.carrier ? CARRIER_NAMES[p.carrier] : null,
    trackingNumber: p.tracking_number,
    trackingUrl: trackingUrl(p.carrier, p.tracking_number),
    description: p.description,
    expectedDate: p.expected_date,
    status: p.status,
  };
}

/**
 * Colis à montrer : pas encore marqués reçus ; un colis livré reste visible 2 jours, un colis en retard une semaine.
 * Les dates connues d'abord, la plus proche en premier.
 */
export function upcomingParcels(rows: ParcelDbRow[], today: string): ParcelDbRow[] {
  const twoDaysAgo = addDays(today, -2);
  const weekAgo = addDays(today, -7);
  return rows
    .filter((p) => !p.received_at)
    .filter((p) => p.status !== "delivered" || p.updated_at.slice(0, 10) >= twoDaysAgo)
    .filter((p) => !p.expected_date || p.expected_date >= weekAgo)
    .sort((a, b) => (a.expected_date ?? "9999").localeCompare(b.expected_date ?? "9999") || b.created_at.localeCompare(a.created_at));
}

export type MailDbRow = {
  id: string;
  from_addr: string | null;
  subject: string | null;
  summary: string | null;
  category: string | null;
  received_at: string | null;
};

export function mailView(m: MailDbRow) {
  return {
    id: m.id,
    from: senderName(m.from_addr ?? ""),
    subject: m.subject ?? "(sans objet)",
    summary: m.summary,
    category: m.category,
    receivedAt: m.received_at,
  };
}

export type DraftDbRow = {
  id: string;
  to_addr: string;
  subject: string;
  body: string;
  status: string;
  created_at: string;
  /** Mail d'origine (jointure PostgREST : un objet, ou un tableau selon le typage). */
  mail: MailRef | MailRef[] | null;
};

type MailRef = { from_addr: string | null; subject: string | null; summary: string | null };

export function draftView(d: DraftDbRow) {
  const mail = Array.isArray(d.mail) ? (d.mail[0] ?? null) : d.mail;
  return {
    id: d.id,
    to: d.to_addr,
    toName: senderName(d.to_addr),
    subject: d.subject,
    body: d.body,
    status: d.status,
    createdAt: d.created_at,
    original: mail ? { from: senderName(mail.from_addr ?? ""), subject: mail.subject, summary: mail.summary } : null,
  };
}

/** Phrase d'en-tête de l'écran Courrier. */
export function overviewLine(counts: { parcelsToday: number; important: number; drafts: number }): string {
  const parts: string[] = [];
  if (counts.parcelsToday) parts.push(counts.parcelsToday > 1 ? `${counts.parcelsToday} colis arrivent aujourd'hui` : "un colis arrive aujourd'hui");
  if (counts.important) parts.push(`${counts.important} mail${counts.important > 1 ? "s" : ""} à voir`);
  if (counts.drafts) parts.push(`${counts.drafts} réponse${counts.drafts > 1 ? "s" : ""} prête${counts.drafts > 1 ? "s" : ""} à valider`);
  if (!parts.length) return "Rien d'urgent dans ta boîte. Elio garde un œil dessus.";
  const text = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} et ${parts.at(-1)}` : parts[0];
  return `${text[0].toUpperCase()}${text.slice(1)}.`;
}

/** Modification d'un brouillon par l'utilisateur. */
export const DraftPatch = z
  .object({
    subject: z.string().trim().min(1, "L'objet ne peut pas être vide").max(300, "L'objet est trop long"),
    body: z.string().trim().min(1, "Le message ne peut pas être vide").max(20_000, "Le message est trop long"),
  })
  .partial()
  .strict();

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/** Identifiant dans /api/<chemin>/<uuid>[/send], ou null. */
export function idAfter(req: Request, segment: string): string | null {
  const m = new RegExp(`/${segment}/(${UUID})(?:/|$)`, "i").exec(new URL(req.url).pathname);
  return m ? m[1].toLowerCase() : null;
}
