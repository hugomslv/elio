// Gmail dans Elio (ELIO-18) : synchro au tick, lecture par Claude, colis, brouillons validés, rappels.
// Principe : un mail est d'abord inscrit (pending), puis « réservé » par une mise à jour conditionnelle
// avant tout traitement. Deux ticks qui se chevauchent ne traitent donc jamais le même mail.

import { canUseElio } from "./billing-core";
import { db, unwrap, type Profile, type TaskRow } from "./db";
import { GmailError, getMessage, gmailProfile, historySince, searchIds, sendRaw } from "./gmail";
import { gmailEnabled, gmailOn } from "./gmailSwitch";
import { buildMime, cleanMailText, initialQuery, mailHeaders, receivedAt, skipReason, toBase64Url, uniqueIds } from "./mail-core";
import { analyzeMail } from "./mailInterpret";
import { mailActions, mailDraft, mailParcels } from "./mail-plan";
import { draftView, mailView, overviewLine, parcelView, upcomingParcels, type DraftDbRow, type MailDbRow, type ParcelDbRow } from "./mail-views";
import { loadBusy, loadCtx, openTasks, runActions, type Ctx, type State } from "./orchestrator";
import {
  matchParcel,
  mergeParcel,
  parcelKey,
  parcelLabel,
  parcelNotice,
  parcelsToNotify,
  type ParcelInput,
  type ParcelRow,
} from "./parcels-core";
import { notify } from "./push";
import { addDays, localToMs, msToLocal, todayLocal, userTimeZone } from "./time";
import { checkLimits, limitsFromEnv, loadUsageState } from "./usage";

/** Bornes d'un tick : le tick partage ses 300 s avec les routines, et Gmail limite le débit. */
export const MAIL_LIMITS = {
  /** Mails lus par Claude par compte et par tick. */
  perUser: 8,
  /** Identifiants inscrits au premier import (14 jours max). */
  initial: 60,
  /** Identifiants inscrits par synchro incrémentale. */
  incremental: 200,
  /** Pause entre deux mails, pour rester loin des quotas Gmail et Anthropic. */
  delayMs: 400,
  /** Verrou d'un compte : un tick bloqué ne bloque pas le suivant plus longtemps. */
  lockMs: 4 * 60_000,
  /** Essais par mail avant d'abandonner. */
  maxAttempts: 3,
  /** Temps total consacré aux mails dans un tick. */
  budgetMs: 150_000,
} as const;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type SyncRow = { owner: string; email: string | null; history_id: string | null };

type MailRow = { id: string; gmail_id: string; status: "pending" | "error"; attempts: number };

/** Bilan d'un tick des mails. Que des compteurs : la réponse finit dans les logs publics de GitHub Actions. */
export type MailTickReport = { users: number; processed: number; skipped: number; failed: number; notified: number };

const iso = (ms: number) => new Date(ms).toISOString();

// ---------- Réservations ----------

/** Prend le verrou du compte. Renvoie l'état de synchro, ou null si un autre tick le tient déjà. */
async function lockSync(owner: string, now: number): Promise<SyncRow | null> {
  unwrap(await db().from("mail_sync").upsert({ owner }, { onConflict: "owner", ignoreDuplicates: true }).select("owner"));
  const rows = unwrap<SyncRow[]>(
    await db()
      .from("mail_sync")
      .update({ locked_until: iso(now + MAIL_LIMITS.lockMs) })
      .eq("owner", owner)
      .or(`locked_until.is.null,locked_until.lt."${iso(now)}"`)
      .select("owner, email, history_id"),
  );
  return rows[0] ?? null;
}

/** Met à jour l'état de synchro et rend le verrou. Ne lève jamais : le verrou expire de toute façon. */
async function unlockSync(owner: string, patch: Record<string, unknown>): Promise<void> {
  try {
    unwrap(await db().from("mail_sync").update({ locked_until: null, ...patch }).eq("owner", owner).select("owner"));
  } catch (err) {
    console.error("mail unlock failed", owner, err);
  }
}

/** Enregistre le nouveau curseur tout de suite (verrou gardé) : un échec plus loin ne refait pas la découverte. */
async function saveCursor(owner: string, cursor: { history_id: string; email: string | null }): Promise<void> {
  unwrap(await db().from("mail_sync").update({ ...cursor, last_error: null }).eq("owner", owner).select("owner"));
}

/** Inscrit des mails à lire. Un mail déjà connu est ignoré (contrainte unique owner + gmail_id). */
async function enqueue(owner: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  unwrap(
    await db()
      .from("mail_messages")
      .upsert(
        ids.map((gmail_id) => ({ owner, gmail_id, status: "pending" })),
        { onConflict: "owner,gmail_id", ignoreDuplicates: true },
      )
      .select("id"),
  );
}

/** Réserve un mail : il passe en « processing » seulement s'il est encore dans l'état lu. */
async function claimMail(owner: string, row: MailRow): Promise<boolean> {
  const rows = unwrap<{ id: string }[]>(
    await db()
      .from("mail_messages")
      .update({ status: "processing", attempts: row.attempts + 1 })
      .eq("owner", owner)
      .eq("id", row.id)
      .eq("status", row.status)
      .eq("attempts", row.attempts)
      .select("id"),
  );
  return rows.length === 1;
}

async function finishMail(owner: string, id: string, patch: Record<string, unknown>): Promise<void> {
  unwrap(await db().from("mail_messages").update({ ...patch, processed_at: new Date().toISOString() }).eq("owner", owner).eq("id", id).select("id"));
}

// ---------- Synchro ----------

/** Nouveaux mails depuis la dernière fois (ou 14 jours au premier import), inscrits dans la file. */
async function discover(ctx: Ctx, sync: SyncRow): Promise<{ history_id: string; email: string | null }> {
  const acc = ctx.google!;
  if (sync.history_id) {
    const h = await historySince(acc, sync.history_id);
    if (h) {
      await enqueue(ctx.userId, uniqueIds(h.ids, MAIL_LIMITS.incremental));
      return { history_id: h.historyId, email: sync.email };
    }
  }
  // Premier import, ou historique expiré : l'historyId est lu AVANT la recherche, pour ne rien rater entre les deux.
  const profile = await gmailProfile(acc);
  await enqueue(ctx.userId, uniqueIds(await searchIds(acc, initialQuery(14), MAIL_LIMITS.initial), MAIL_LIMITS.initial));
  return { history_id: profile.historyId, email: profile.emailAddress };
}

/** Mails à lire : en attente, ou en erreur avec encore des essais. Les plus anciens d'abord. */
async function queue(owner: string): Promise<MailRow[]> {
  return unwrap<MailRow[]>(
    await db()
      .from("mail_messages")
      .select("id, gmail_id, status, attempts")
      .eq("owner", owner)
      .in("status", ["pending", "error"])
      .lt("attempts", MAIL_LIMITS.maxAttempts)
      .order("created_at", { ascending: true })
      .limit(MAIL_LIMITS.perUser),
  );
}

/** Lit un mail réservé, range ce qu'il contient et le marque traité. */
async function processMail(
  ctx: Ctx,
  row: MailRow,
  myEmail: string | null,
  state: () => Promise<State>,
  now: number,
): Promise<"done" | "skipped"> {
  const msg = await getMessage(ctx.google!, row.gmail_id);
  const h = mailHeaders(msg);
  const base = { thread_id: msg.threadId ?? null, from_addr: h.from, subject: h.subject, received_at: receivedAt(msg) };
  const reason = skipReason(msg.labelIds);
  if (reason) {
    await finishMail(ctx.userId, row.id, { ...base, status: "skipped", category: reason });
    return "skipped";
  }

  const text = cleanMailText(msg);
  const analysis = await analyzeMail(ctx.userId, {
    from: h.from,
    to: h.to,
    subject: h.subject,
    receivedAt: base.received_at,
    text,
    firstName: ctx.profile.first_name,
    today: todayLocal(now, userTimeZone(ctx.profile.timezone)),
  });
  if (!analysis) {
    await finishMail(ctx.userId, row.id, { ...base, status: "done", important: false });
    return "done";
  }

  if (ctx.google) {
    const s = await state();
    const actions = mailActions(analysis, { busy: s.busy, tasks: s.tasks, now, toMs: (d, t) => localToMs(d, t), receivedAt: base.received_at });
    if (actions.length) await runActions(ctx, actions, s, now);
  }
  const parcels = mailParcels(analysis, text, h.from);
  for (const p of parcels) await saveParcel(ctx.userId, p, row.id);
  const draft = mailDraft(analysis, h, myEmail);
  if (draft) {
    unwrap(
      await db()
        .from("mail_drafts")
        .upsert(
          { owner: ctx.userId, mail_id: row.id, thread_id: base.thread_id, to_addr: draft.to, subject: draft.subject, body: draft.body, in_reply_to: draft.inReplyTo, refs: draft.refs },
          { onConflict: "mail_id", ignoreDuplicates: true },
        )
        .select("id"),
    );
  }
  await finishMail(ctx.userId, row.id, {
    ...base,
    status: "done",
    important: analysis.important || parcels.length > 0 || !!draft,
    category: analysis.category,
    summary: analysis.summary.slice(0, 300),
  });
  return "done";
}

/** Crée le colis, ou complète celui qui existe déjà (même suivi, même commande). */
export async function saveParcel(owner: string, p: ParcelInput, mailId: string | null): Promise<void> {
  const key = parcelKey(p);
  if (!key) return;
  const since = iso(Date.now() - 60 * 86_400_000);
  const existing = unwrap<ParcelRow[]>(await db().from("parcels").select("*").eq("owner", owner).gte("created_at", since));
  const found = matchParcel(existing, p);
  if (found) {
    unwrap(
      await db()
        .from("parcels")
        .update({ ...mergeParcel(found, p), updated_at: new Date().toISOString() })
        .eq("owner", owner)
        .eq("id", found.id)
        .select("id"),
    );
    return;
  }
  unwrap(
    await db()
      .from("parcels")
      .upsert(
        {
          owner,
          dedupe_key: key,
          merchant: p.merchant,
          carrier: p.carrier,
          tracking_number: p.trackingNumber,
          order_ref: p.orderRef,
          description: p.description,
          expected_date: p.expectedDate,
          status: p.status,
          mail_id: mailId,
        },
        { onConflict: "owner,dedupe_key", ignoreDuplicates: true },
      )
      .select("id"),
  );
}

/** Synchro d'un compte : nouveaux mails inscrits, puis quelques-uns lus. */
async function syncUser(
  ctx: Ctx,
  sync: SyncRow,
  now: number,
  report: MailTickReport,
  pause: (ms: number) => Promise<void>,
  /** Instant (Date.now) au-delà duquel on ne commence plus de mail : le reste attend le tick suivant. */
  deadline: number,
): Promise<void> {
  const found = await discover(ctx, sync);
  await saveCursor(ctx.userId, found);

  // Plafond mensuel atteint : on garde les mails en file, Claude les lira le mois prochain.
  const limit = checkLimits(await loadUsageState(ctx.userId, now), { ...limitsFromEnv(), dailyMessages: Infinity });
  if (!limit.ok) return;

  let cached: State | null = null;
  const state = async () => (cached ??= { busy: await loadBusy(ctx, now), tasks: (await openTasks(ctx)) as TaskRow[] });
  const rows = await queue(ctx.userId);
  for (const [i, row] of rows.entries()) {
    // Un mail réservé puis coupé par la limite de 300 s resterait « en cours » : on n'en commence pas un de trop.
    if (Date.now() > deadline) break;
    if (i > 0) await pause(MAIL_LIMITS.delayMs);
    if (!(await claimMail(ctx.userId, row))) continue;
    try {
      const outcome = await processMail(ctx, row, found.email, state, now);
      report[outcome === "done" ? "processed" : "skipped"]++;
    } catch (err) {
      console.error("mail failed", ctx.userId, row.id, (err as Error).message);
      report.failed++;
      try {
        await finishMail(ctx.userId, row.id, { status: "error" });
      } catch (e) {
        console.error("mail error mark failed", row.id, e);
      }
      // Accès Gmail retiré : inutile d'insister sur les autres mails de ce compte.
      if (err instanceof GmailError && (err.status === 401 || err.status === 403)) break;
    }
  }
}

/** Comptes avec Gmail activé (et donc Google relié). */
async function gmailProfiles(): Promise<Profile[]> {
  return unwrap<Profile[]>(await db().from("profiles").select("*").eq("gmail_enabled", true).not("google_refresh_token", "is", null));
}

/** Tick des mails, appelé par /api/cron/tick après les routines. */
export async function mailTick(
  now = Date.now(),
  pause: (ms: number) => Promise<void> = sleep,
  /** Temps laissé par les routines dans le même tick (la route est limitée à 300 s). */
  budgetMs: number = MAIL_LIMITS.budgetMs,
): Promise<MailTickReport> {
  const started = Date.now();
  const budget = Math.min(budgetMs, MAIL_LIMITS.budgetMs);
  const report: MailTickReport = { users: 0, processed: 0, skipped: 0, failed: 0, notified: 0 };
  if (!gmailEnabled()) return report;
  for (const p of await gmailProfiles()) {
    if (Date.now() > started + budget) break;
    // Essai fini et pas d'abonnement : Elio ne lit plus les mails (pas d'appel à Claude à nos frais).
    if (!canUseElio(p, now)) continue;
    const ctx = await loadCtx(p.user_id, p);
    // Jeton Google illisible (clé absente ou changée) : rien à lire tant que l'utilisateur n'a pas reconnecté.
    if (!ctx.google) continue;
    report.users++;
    try {
      const sync = await lockSync(p.user_id, now);
      if (sync) {
        try {
          await syncUser(ctx, sync, now, report, pause, started + budget);
          await unlockSync(p.user_id, { last_sync_at: iso(now) });
        } catch (err) {
          console.error("mail sync failed", p.user_id, (err as Error).message);
          report.failed++;
          await unlockSync(p.user_id, { last_error: (err as Error).message.slice(0, 200) });
        }
      }
    } catch (err) {
      console.error("mail lock failed", p.user_id, (err as Error).message);
      report.failed++;
    }
    try {
      report.notified += await notifyParcels(ctx, now);
    } catch (err) {
      console.error("parcel notify failed", p.user_id, (err as Error).message);
    }
  }
  return report;
}

// ---------- Colis : rappels et to-do du matin ----------

/** Colis qui attendent encore, attendus entre deux dates locales. */
async function waitingParcels(owner: string, from: string, to: string): Promise<ParcelRow[]> {
  return unwrap<ParcelRow[]>(
    await db()
      .from("parcels")
      .select("*")
      .eq("owner", owner)
      .gte("expected_date", from)
      .lte("expected_date", to)
      .is("received_at", null)
      .neq("status", "delivered"),
  );
}

/** Marque un rappel comme envoyé, seulement s'il ne l'était pas : renvoie les colis réellement réservés. */
async function claimNotice(owner: string, ids: string[], field: "notified_eve_at" | "notified_day_at"): Promise<string[]> {
  if (!ids.length) return [];
  const rows = unwrap<{ id: string }[]>(
    await db().from("parcels").update({ [field]: new Date().toISOString() }).eq("owner", owner).in("id", ids).is(field, null).select("id"),
  );
  return rows.map((r) => r.id);
}

/** Rappels de colis : la veille au soir et le jour même. Renvoie le nombre de notifications envoyées. */
export async function notifyParcels(ctx: Ctx, now: number): Promise<number> {
  const tz = userTimeZone(ctx.profile.timezone);
  const local = msToLocal(now, tz);
  const tomorrow = addDays(local.date, 1);
  const parcels = await waitingParcels(ctx.userId, local.date, tomorrow);
  const due = parcelsToNotify(parcels, local, tomorrow, ctx.settings.morningTime);
  let sent = 0;
  for (const when of ["eve", "day"] as const) {
    const ids = await claimNotice(ctx.userId, due[when].map((p) => p.id), when === "eve" ? "notified_eve_at" : "notified_day_at");
    const list = due[when].filter((p) => ids.includes(p.id));
    if (!list.length) continue;
    const { title, body } = parcelNotice(list, when);
    await notify(ctx.userId, title, body, "/mail");
    sent++;
  }
  return sent;
}

/**
 * Lignes « courrier » de la to-do du matin : colis attendus aujourd'hui, mails importants reçus depuis hier,
 * réponses à valider. Les colis cités ici ne déclenchent plus de rappel séparé le jour même.
 */
export async function morningMail(ctx: Ctx, today: string): Promise<string[]> {
  if (!gmailOn(ctx.profile)) return [];
  const tz = userTimeZone(ctx.profile.timezone);
  const parcels = (await waitingParcels(ctx.userId, today, today)).filter((p) => !p.notified_day_at);
  const since = iso(localToMs(addDays(today, -1), "00:00", tz));
  const [important, drafts] = await Promise.all([
    db().from("mail_messages").select("id", { count: "exact", head: true }).eq("owner", ctx.userId).eq("important", true).gte("received_at", since),
    db().from("mail_drafts").select("id", { count: "exact", head: true }).eq("owner", ctx.userId).eq("status", "pending"),
  ]);
  const lines = parcels.map((p) => `Colis attendu : ${parcelLabel(p)}`);
  const mail = mailCountsLine(important.count ?? 0, drafts.count ?? 0);
  if (mail) lines.push(mail);
  await claimNotice(ctx.userId, parcels.map((p) => p.id), "notified_day_at");
  return lines;
}

/** « Courrier : 3 mails importants, 1 réponse à valider », ou null s'il n'y a rien. */
export function mailCountsLine(important: number, drafts: number): string | null {
  const parts = [
    important ? `${important} mail${important > 1 ? "s" : ""} important${important > 1 ? "s" : ""}` : null,
    drafts ? `${drafts} réponse${drafts > 1 ? "s" : ""} à valider` : null,
  ].filter(Boolean);
  return parts.length ? `Courrier : ${parts.join(", ")}` : null;
}

// ---------- Brouillons ----------

export type DraftRow = {
  id: string;
  mail_id: string | null;
  thread_id: string | null;
  to_addr: string;
  subject: string;
  body: string;
  in_reply_to: string | null;
  refs: string | null;
  status: "pending" | "sending" | "sent" | "discarded";
};

/**
 * Envoie un brouillon validé par l'utilisateur. Le brouillon est réservé (pending -> sending) avant l'envoi :
 * deux taps rapides n'envoient qu'un mail. Si Gmail refuse, il redevient modifiable.
 */
export async function sendDraft(ctx: Ctx, id: string): Promise<DraftRow | null> {
  const claimed = unwrap<DraftRow[]>(
    await db().from("mail_drafts").update({ status: "sending" }).eq("owner", ctx.userId).eq("id", id).eq("status", "pending").select("*"),
  )[0];
  if (!claimed) return null;
  let gmailId: string;
  try {
    if (!ctx.google || !gmailOn(ctx.profile)) throw new Error("Gmail n'est pas connecté");
    const from = unwrap<{ email: string | null }[]>(await db().from("mail_sync").select("email").eq("owner", ctx.userId))[0]?.email ?? null;
    const raw = toBase64Url(
      buildMime({ from, to: claimed.to_addr, subject: claimed.subject, body: claimed.body, inReplyTo: claimed.in_reply_to, references: claimed.refs }),
    );
    gmailId = await sendRaw(ctx.google, raw, claimed.thread_id);
  } catch (err) {
    await db().from("mail_drafts").update({ status: "pending" }).eq("owner", ctx.userId).eq("id", id).eq("status", "sending");
    throw err;
  }
  // Le mail est parti : quoi qu'il arrive ensuite, le brouillon ne doit plus jamais redevenir envoyable.
  const now = new Date().toISOString();
  const sent = { ...claimed, status: "sent" as const };
  try {
    return (
      unwrap<DraftRow[]>(
        await db()
          .from("mail_drafts")
          .update({ status: "sent", gmail_sent_id: gmailId, sent_at: now, updated_at: now })
          .eq("owner", ctx.userId)
          .eq("id", id)
          .select("*"),
      )[0] ?? sent
    );
  } catch (err) {
    console.error("draft sent but not marked", ctx.userId, id, (err as Error).message);
    return sent;
  }
}

/** Coupe Gmail dans Elio : plus de lecture, et tout ce qui venait des mails est effacé. */
export async function disableGmail(owner: string): Promise<void> {
  unwrap(await db().from("profiles").update({ gmail_enabled: false }).eq("user_id", owner).select("user_id"));
  for (const table of ["mail_drafts", "parcels", "mail_messages", "mail_sync"]) {
    unwrap(await db().from(table).delete().eq("owner", owner).select("owner"));
  }
}

// ---------- Lecture pour les apps ----------

/** Colis à venir de l'utilisateur (GET /api/parcels). */
export async function listParcels(ctx: Ctx, now = Date.now()) {
  if (!gmailEnabled()) return [];
  const today = todayLocal(now, userTimeZone(ctx.profile.timezone));
  const rows = unwrap<ParcelDbRow[]>(
    await db()
      .from("parcels")
      .select("*")
      .eq("owner", ctx.userId)
      .is("received_at", null)
      .gte("created_at", iso(now - 60 * 86_400_000))
      .limit(100),
  );
  return upcomingParcels(rows, today).map(parcelView);
}

/** Écran Courrier (GET /api/mail) : colis, mails importants des 14 derniers jours, réponses à valider. */
export async function mailOverview(ctx: Ctx, now = Date.now()) {
  const connected = !!ctx.google && gmailOn(ctx.profile);
  if (!connected) return { connected, email: null, lastSyncAt: null, summary: null, parcels: [], important: [], drafts: [] };
  const today = todayLocal(now, userTimeZone(ctx.profile.timezone));
  const [sync, important, drafts, parcels] = await Promise.all([
    db().from("mail_sync").select("email, last_sync_at").eq("owner", ctx.userId).then(unwrap<{ email: string | null; last_sync_at: string | null }[]>),
    db()
      .from("mail_messages")
      .select("id, from_addr, subject, summary, category, received_at")
      .eq("owner", ctx.userId)
      .eq("status", "done")
      .eq("important", true)
      .gte("received_at", iso(now - 14 * 86_400_000))
      .order("received_at", { ascending: false })
      .limit(30)
      .then(unwrap<MailDbRow[]>),
    db()
      .from("mail_drafts")
      .select("id, to_addr, subject, body, status, created_at, mail:mail_messages(from_addr, subject, summary)")
      .eq("owner", ctx.userId)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(20)
      .then(unwrap<DraftDbRow[]>),
    listParcels(ctx, now),
  ]);
  return {
    connected,
    email: sync[0]?.email ?? null,
    lastSyncAt: sync[0]?.last_sync_at ?? null,
    summary: overviewLine({
      parcelsToday: parcels.filter((p) => p.expectedDate === today && p.status !== "delivered").length,
      important: important.filter((m) => (m.received_at ?? "") >= iso(now - 86_400_000)).length,
      drafts: drafts.length,
    }),
    parcels,
    important: important.map(mailView),
    drafts: drafts.map(draftView),
  };
}

/** Modifie un brouillon encore en attente ; null s'il n'existe pas ou n'est plus modifiable. */
export async function updateDraft(ctx: Ctx, id: string, patch: { subject?: string; body?: string }) {
  const rows = unwrap<DraftDbRow[]>(
    await db()
      .from("mail_drafts")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("owner", ctx.userId)
      .eq("id", id)
      .eq("status", "pending")
      .select("id, to_addr, subject, body, status, created_at, mail:mail_messages(from_addr, subject, summary)"),
  );
  return rows[0] ? draftView(rows[0]) : null;
}

/** Jette un brouillon en attente ; faux s'il n'existe pas ou n'est plus en attente. */
export async function discardDraft(ctx: Ctx, id: string): Promise<boolean> {
  const rows = unwrap<{ id: string }[]>(
    await db()
      .from("mail_drafts")
      .update({ status: "discarded", updated_at: new Date().toISOString() })
      .eq("owner", ctx.userId)
      .eq("id", id)
      .eq("status", "pending")
      .select("id"),
  );
  return rows.length === 1;
}

/** Marque un colis comme reçu : il disparaît de la liste et plus aucun rappel ne part. */
export async function markParcelReceived(ctx: Ctx, id: string): Promise<boolean> {
  const rows = unwrap<{ id: string }[]>(
    await db()
      .from("parcels")
      .update({ received_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("owner", ctx.userId)
      .eq("id", id)
      .select("id"),
  );
  return rows.length === 1;
}
