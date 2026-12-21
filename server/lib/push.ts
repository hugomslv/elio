// Notifications : web push pour le site (sur iPhone, quand il est ajouté à l'écran d'accueil, iOS 16.4+)
// notifications natives de l'app mobile via le service push d'Expo, et Telegram si l'utilisateur l'a activé.

import webpush from "web-push";
import { db, unwrap } from "./db";
import {
  buildMessages,
  chunk,
  parseReceiptsResponse,
  parseSendResponse,
  readReceipts,
  readTickets,
  RECEIPT_DELAY_MS,
  RECEIPTS_BATCH_SIZE,
  tokensToPrune,
  type SentTicket,
  type StoredTicket,
} from "./expoPush-core";
import { notifyTelegram } from "./telegram";

let ready = false;
function setup() {
  if (ready) return;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) throw new Error("NEXT_PUBLIC_VAPID_PUBLIC_KEY et VAPID_PRIVATE_KEY doivent être définis");
  webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? "mailto:contact@elio.app", pub, priv);
  ready = true;
}

export async function saveSubscription(userId: string, sub: webpush.PushSubscription): Promise<void> {
  unwrap(await db().from("push_subscriptions").upsert({ endpoint: sub.endpoint, owner: userId, subscription: sub }).select());
}

/** Envoie une notification à tous les appareils d'un utilisateur (site, app, Telegram). Les abonnements expirés sont retirés. */
export async function notify(userId: string, title: string, body: string, url = "/"): Promise<number> {
  // Un canal en échec (ex. clés VAPID absentes) n'empêche pas les autres ; on ne lève que si tous échouent.
  const results = await Promise.allSettled([
    notifyWeb(userId, title, body, url),
    notifyExpo(userId, title, body, url),
    notifyTelegram(userId, title, body),
  ]);
  const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed.length === results.length) throw failed[0].reason;
  for (const f of failed) console.error("notify failed", f.reason);
  return results.reduce((n, r) => n + (r.status === "fulfilled" ? r.value : 0), 0);
}

async function notifyWeb(userId: string, title: string, body: string, url: string): Promise<number> {
  const subs = unwrap<{ endpoint: string; subscription: webpush.PushSubscription }[]>(
    await db().from("push_subscriptions").select("endpoint, subscription").eq("owner", userId),
  );
  // Les clés VAPID ne sont exigées que s'il y a un abonnement web : l'app seule fonctionne sans.
  if (!subs.length) return 0;
  setup();
  let sent = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification(s.subscription, JSON.stringify({ title, body, url }));
      sent++;
    } catch (err) {
      const code = (err as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db().from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      else console.error("push failed", err);
    }
  }
  return sent;
}

// --- App mobile (Expo) ---

const EXPO_SEND_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";
/** Un lot qui ne répond pas ne doit pas bloquer toute la routine du cron. */
const EXPO_TIMEOUT_MS = 10_000;

/** Enregistre le jeton Expo de l'appareil. Un jeton déjà connu change de propriétaire (autre compte sur le même téléphone). */
export async function saveExpoToken(userId: string, token: string): Promise<void> {
  unwrap(
    await db()
      .from("expo_push_tokens")
      .upsert({ token, owner: userId, last_used_at: new Date().toISOString() }, { onConflict: "token" })
      .select(),
  );
  const rows = unwrap<{ token: string; last_used_at: string }[]>(
    await db().from("expo_push_tokens").select("token, last_used_at").eq("owner", userId),
  );
  const extra = tokensToPrune(rows);
  if (extra.length) unwrap(await db().from("expo_push_tokens").delete().eq("owner", userId).in("token", extra).select());
}

/** Oublie le jeton de cet appareil (déconnexion). Seul son propriétaire peut le retirer. */
export async function deleteExpoToken(userId: string, token: string): Promise<void> {
  unwrap(await db().from("expo_push_tokens").delete().eq("owner", userId).eq("token", token).select());
}

function expoHeaders(): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json", "Content-Type": "application/json" };
  // Facultatif : à définir si l'« envoi sécurisé » est activé dans le projet Expo (expo.dev > Credentials).
  if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
  return headers;
}

async function notifyExpo(userId: string, title: string, body: string, url: string): Promise<number> {
  const rows = unwrap<{ token: string }[]>(await db().from("expo_push_tokens").select("token").eq("owner", userId));
  if (!rows.length) return 0;

  const headers = expoHeaders();
  let sent = 0;
  const dead: string[] = [];
  const accepted: SentTicket[] = [];
  for (const batch of chunk(buildMessages(rows.map((r) => r.token), title, body, url))) {
    try {
      const res = await fetch(EXPO_SEND_URL, {
        method: "POST",
        headers,
        body: JSON.stringify(batch),
        signal: AbortSignal.timeout(EXPO_TIMEOUT_MS),
      });
      const tickets = parseSendResponse(await res.json().catch(() => null));
      if (!res.ok || !tickets) {
        console.error("expo push failed", res.status);
        continue;
      }
      const outcome = readTickets(batch, tickets);
      sent += outcome.sent;
      dead.push(...outcome.dead);
      accepted.push(...outcome.tickets);
      if (outcome.errors.length) console.error("expo push errors", outcome.errors);
    } catch (err) {
      console.error("expo push failed", err);
    }
  }
  if (dead.length) {
    const { error } = await db().from("expo_push_tokens").delete().eq("owner", userId).in("token", dead);
    if (error) console.error("expo push: suppression des jetons morts impossible", error.message);
  }
  if (accepted.length) {
    // Les reçus seront lus par le tick (checkReceipts). Un échec ici ne remet pas l'envoi en cause.
    const { error } = await db()
      .from("expo_push_tickets")
      .insert(accepted.map((t) => ({ id: t.id, token: t.token, owner: userId })));
    if (error) console.error("expo push: tickets non enregistrés", error.message);
  }
  return sent;
}

/** Identifiants passés dans l'URL (filtre « in ») : par petits paquets pour ne pas dépasser sa longueur. */
const DELETE_CHUNK = 100;

export type ReceiptsReport = { checked: number; pruned: number };

/**
 * Lit les reçus Expo des notifications envoyées il y a au moins 15 min (appelé par le tick), par lots
 * de 1000, au plus `maxBatches` lots. Les jetons des appareils désinscrits sont supprimés, sauf si
 * l'appareil s'est réinscrit depuis l'envoi. Les tickets lus (ou de plus de 24 h) sont retirés.
 */
export async function checkReceipts(now = Date.now(), maxBatches = 5): Promise<ReceiptsReport> {
  const report: ReceiptsReport = { checked: 0, pruned: 0 };
  const before = new Date(now - RECEIPT_DELAY_MS).toISOString();
  for (let i = 0; i < maxBatches; i++) {
    const tickets = unwrap<StoredTicket[]>(
      await db()
        .from("expo_push_tickets")
        .select("id, token, owner, created_at")
        .lte("created_at", before)
        .order("created_at")
        .limit(RECEIPTS_BATCH_SIZE),
    );
    if (!tickets.length) break;

    const res = await fetch(EXPO_RECEIPTS_URL, {
      method: "POST",
      headers: expoHeaders(),
      body: JSON.stringify({ ids: tickets.map((t) => t.id) }),
      signal: AbortSignal.timeout(EXPO_TIMEOUT_MS),
    });
    const receipts = parseReceiptsResponse(await res.json().catch(() => null));
    if (!res.ok || !receipts) {
      console.error("expo receipts failed", res.status);
      break;
    }

    const outcome = readReceipts(tickets, receipts, now);
    if (outcome.errors.length) console.error("expo receipts errors", outcome.errors);
    for (const t of outcome.dead) {
      // Le cron agit pour chaque compte : on vise le propriétaire du ticket, et seulement un jeton
      // qui n'a pas été confirmé de nouveau par l'app depuis l'envoi.
      const { data, error } = await db()
        .from("expo_push_tokens")
        .delete()
        .eq("owner", t.owner)
        .eq("token", t.token)
        .lte("last_used_at", t.created_at)
        .select("token");
      if (error) console.error("expo receipts: suppression du jeton impossible", error.message);
      else report.pruned += data.length;
    }
    for (const ids of chunk(outcome.settled, DELETE_CHUNK)) {
      unwrap(await db().from("expo_push_tickets").delete().in("id", ids));
    }
    report.checked += outcome.settled.length;
    // Rien de lisible dans ce lot (reçus pas encore prêts) : on réessaiera au prochain tick.
    if (outcome.settled.length < tickets.length) break;
  }
  return report;
}
