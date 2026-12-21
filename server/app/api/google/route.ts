import { route } from "@/lib/api";
import { db, unwrap } from "@/lib/db";
import { revokeToken } from "@/lib/gcal";

/** Déconnecte Google : on révoque l'accès chez Google puis on oublie le jeton. */
export const DELETE = route(async (ctx) => {
  const token = ctx.profile.google_refresh_token;
  const revoked = token ? await revokeToken(token) : true;
  unwrap(await db().from("profiles").update({ google_refresh_token: null }).eq("user_id", ctx.userId).select("user_id"));
  return { googleConnected: false, revoked };
});
