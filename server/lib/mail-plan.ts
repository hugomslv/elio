// Logique pure : ce qu'Elio fait d'un mail analysé (actions pour l'orchestrateur, colis, brouillon), sans doublon.

import type { Action } from "./interpret";
import type { MailHeaders } from "./mail-core";
import { isNoReply, parseAddress, replySubject } from "./mail-core";
import type { MailAnalysis } from "./mailInterpret";
import { carrierFromText, carrierFromTracking, findTrackingNumbers, normalizeTracking, type ParcelInput } from "./parcels-core";
import type { Busy } from "./planner";

/** Titre comparable : sans accents, casse ni ponctuation. */
export function normTitle(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const similar = (a: string, b: string) => {
  const x = normTitle(a);
  const y = normTitle(b);
  return !!x && !!y && (x === y || x.includes(y) || y.includes(x));
};

/** Un rendez-vous au même moment (à 5 min près) et au titre proche existe déjà dans l'agenda. */
export function isDuplicateEvent(busy: Busy[], ev: { title: string; start: number }): boolean {
  return busy.some((b) => Math.abs(b.start - ev.start) <= 5 * 60_000 && similar(b.title, ev.title));
}

/** Une tâche ouverte au titre proche existe déjà. */
export function isDuplicateTask(tasks: { title: string }[], title: string): boolean {
  return tasks.some((t) => similar(t.title, title));
}

/** Date du mail, au format court « 21.12 », pour dater les faits sur une personne. */
const short = (iso: string | null) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}` : null);

/**
 * Actions à donner à l'orchestrateur (planificateur compris). Les rendez-vous passés ou déjà dans l'agenda,
 * et les tâches déjà ouvertes, sont écartés : un même mail ou un rappel du même rendez-vous ne crée rien de plus.
 */
export function mailActions(
  a: MailAnalysis,
  ctx: { busy: Busy[]; tasks: { title: string }[]; now: number; toMs: (date: string, time: string) => number; receivedAt: string | null },
): Action[] {
  const out: Action[] = [];
  const seen: Busy[] = [...ctx.busy];
  for (const e of a.events) {
    if (seen.length - ctx.busy.length >= 3) break;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date) || !/^\d{2}:\d{2}$/.test(e.start)) continue;
    const start = ctx.toMs(e.date, e.start);
    if (!Number.isFinite(start) || start < ctx.now || isDuplicateEvent(seen, { title: e.title, start })) continue;
    seen.push({ id: `mail:${out.length}`, title: e.title, kind: "fixed", start, end: start });
    out.push({ type: "add_event", title: e.title, date: e.date, start: e.start, end: e.end, durationMin: e.durationMin, people: e.people });
  }
  const tasks = [...ctx.tasks];
  for (const t of a.tasks) {
    if (tasks.length - ctx.tasks.length >= 3) break;
    if (!t.title.trim() || isDuplicateTask(tasks, t.title)) continue;
    tasks.push({ title: t.title });
    out.push({
      type: "add_task",
      title: t.title,
      durationMin: Math.min(Math.max(t.durationMin, 5), 240),
      deadline: t.deadline,
      earliest: null,
      priority: Math.min(Math.max(t.priority, 1), 3),
      schoolOk: false,
    });
  }
  const when = short(ctx.receivedAt);
  for (const p of a.people.slice(0, 3)) {
    if (!p.name.trim() || !p.facts.length) continue;
    out.push({
      type: "person_info",
      name: p.name,
      birthday: null,
      group: null,
      relationToMe: null,
      facts: p.facts.map((f) => (when ? `${f} (mail du ${when})` : f)),
      interests: [],
      giftIdeas: [],
      relations: [],
    });
  }
  for (const n of a.notes.slice(0, 2)) if (n.trim()) out.push({ type: "note", text: n, tags: ["mail"] });
  return out;
}

/** Colis repérés, nettoyés : numéro de suivi vérifié, transporteur déduit du numéro si besoin. */
export function mailParcels(a: MailAnalysis, text: string, from: string): ParcelInput[] {
  const inText = findTrackingNumbers(text);
  const out: ParcelInput[] = a.parcels.map((p) => {
    const tracking = normalizeTracking(p.trackingNumber);
    return {
      merchant: p.merchant?.trim() || null,
      carrier: carrierFromTracking(tracking) ?? carrierFromText(p.carrier) ?? carrierFromText(from),
      trackingNumber: tracking,
      orderRef: p.orderNumber?.trim() || null,
      description: p.description?.trim() || null,
      expectedDate: p.expectedDate && /^\d{4}-\d{2}-\d{2}$/.test(p.expectedDate) ? p.expectedDate : null,
      status: p.status,
    };
  });
  // Un seul colis sans numéro alors que le texte en contient un sans ambiguïté : on le complète.
  if (out.length === 1 && !out[0].trackingNumber && inText.length === 1) {
    out[0].trackingNumber = inText[0].number;
    out[0].carrier ??= inText[0].carrier;
  }
  return out.filter((p) => p.trackingNumber || p.orderRef || p.merchant);
}

export type DraftInput = { to: string; subject: string; body: string; inReplyTo: string | null; refs: string | null };

/** Brouillon de réponse, seulement à une vraie personne qui attend une réponse. */
export function mailDraft(a: MailAnalysis, h: MailHeaders, myEmail: string | null): DraftInput | null {
  if (!a.reply.needed || !a.reply.draft?.trim() || h.listUnsubscribe) return null;
  const to = parseAddress(h.replyTo ?? h.from);
  if (!to || isNoReply(to.email) || (myEmail && to.email === myEmail.toLowerCase())) return null;
  return {
    // Nom entre guillemets : une virgule dans le nom affiché ne doit jamais ajouter de destinataire.
    to: to.name ? `"${to.name.replace(/["\\]/g, "")}" <${to.email}>` : to.email,
    subject: replySubject(h.subject),
    body: a.reply.draft.trim(),
    inReplyTo: h.messageId,
    refs: h.references,
  };
}
