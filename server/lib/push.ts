// Notifications : web push pour le site (sur iPhone, quand il est ajouté à l'écran d'accueil, iOS 16.4+)
// notifications natives de l'app mobile via le service push d'Expo, et Telegram si l'utilisateur l'a activé.

import webpush from "web-push";
import { db, unwrap } from "./db";
import { buildMessages, chunk, parseSendResponse, readTickets, tokensToPrune } from "./expoPush-core";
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

async function notifyExpo(userId: string, title: string, body: string, url: string): Promise<number> {
  const rows = unwrap<{ token: string }[]>(await db().from("expo_push_tokens").select("token").eq("owner", userId));
  if (!rows.length) return 0;

  const headers: Record<string, string> = { Accept: "application/json", "Content-Type": "application/json" };
  // Facultatif : à définir si l'« envoi sécurisé » est activé dans le projet Expo (expo.dev > Credentials).
  if (process.env.EXPO_ACCESS_TOKEN) headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;

  let sent = 0;
  const dead: string[] = [];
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
      if (outcome.errors.length) console.error("expo push errors", outcome.errors);
    } catch (err) {
      console.error("expo push failed", err);
    }
  }
  if (dead.length) {
    const { error } = await db().from("expo_push_tokens").delete().eq("owner", userId).in("token", dead);
    if (error) console.error("expo push: suppression des jetons morts impossible", error.message);
  }
  return sent;
}
