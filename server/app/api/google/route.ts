import { route } from "@/lib/api";
import { db, unwrap } from "@/lib/db";
import { revokeToken } from "@/lib/gcal";
import { disableGmail } from "@/lib/mail";

/** Déconnecte Google : on révoque l'accès chez Google (Agenda et Gmail) puis on oublie le jeton et les données des mails. */
export const DELETE = route(async (ctx) => {
  const token = ctx.profile.google_refresh_token;
  const revoked = token ? await revokeToken(token) : true;
  unwrap(await db().from("profiles").update({ google_refresh_token: null }).eq("user_id", ctx.userId).select("user_id"));
  if (ctx.profile.gmail_enabled) await disableGmail(ctx.userId);
  return { googleConnected: false, gmailConnected: false, revoked };
});
