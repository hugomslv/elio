// Notifications web push : sur iPhone, elles marchent quand l'app est ajoutée à l'écran d'accueil (iOS 16.4+).

import webpush from "web-push";
import { db, unwrap } from "./db";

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

/** Envoie une notification à tous les appareils d'un utilisateur. Les abonnements expirés sont retirés. */
export async function notify(userId: string, title: string, body: string, url = "/"): Promise<number> {
  setup();
  const subs = unwrap<{ endpoint: string; subscription: webpush.PushSubscription }[]>(
    await db().from("push_subscriptions").select("endpoint, subscription").eq("owner", userId),
  );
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
