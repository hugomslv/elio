import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { db, unwrap } from "@/lib/db";
import { exchangeCode, gmailUpdate, hasGmailScopes } from "@/lib/gcal";
import { gmailEnabled } from "@/lib/gmailSwitch";
import { consumeToken, type TokenPurpose } from "@/lib/googleLink";
import { googleTokenKey, sealGoogleToken } from "@/lib/googleToken";
import { callbackUrl, SCOPE_COOKIE, STATE_COOKIE } from "@/lib/googleOAuth";
import { googleResultPage } from "@/lib/googlePage";

/**
 * Retour de Google : le state désigne l'utilisateur (pas besoin du cookie de session, absent du navigateur
 * ouvert par l'app). On garde le refresh token dans son profil, chiffré (ELIO-40) : sans CALENDAR_SECRET_KEY,
 * on refuse avant même d'échanger le code.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const state = url.searchParams.get("state");
  const jar = await cookies();
  const expected = jar.get(STATE_COOKIE)?.value;
  const gmailRequested = jar.get(SCOPE_COOKIE)?.value === "gmail" && gmailEnabled();
  const flow = state && state === expected ? await consumeToken(state, ["web", "app"]) : null;
  if (!flow) return done(req, null, "expired");

  const code = url.searchParams.get("code");
  if (!code) return done(req, flow.purpose, url.searchParams.get("error") === "access_denied" ? "cancelled" : "error");

  const key = googleTokenKey();
  if (!key) {
    console.error("CALENDAR_SECRET_KEY manque : connexion Google refusée (le jeton doit être chiffré)");
    return done(req, flow.purpose, "error");
  }

  let account: Awaited<ReturnType<typeof exchangeCode>> | undefined;
  try {
    account = await exchangeCode(code, callbackUrl(req));
  } catch (err) {
    console.error(err);
  }
  if (!account?.refreshToken) return done(req, flow.purpose, "error");
  unwrap(
    await db()
      .from("profiles")
      .update({ google_refresh_token: sealGoogleToken(account.refreshToken, key), ...gmailUpdate(gmailRequested, hasGmailScopes(account.scopes)) })
      .eq("user_id", flow.userId)
      .select("user_id"),
  );
  if (gmailRequested && !hasGmailScopes(account.scopes)) return done(req, flow.purpose, "gmail_missing", account.email);
  return done(req, flow.purpose, "connected", account.email, gmailRequested);
}

/**
 * Le site revient sur l'accueil ; l'app reçoit une page qui renvoie vers elio:// et affiche le compte Google relié,
 * pour qu'on voie tout de suite si ce n'est pas le bon.
 */
function done(
  req: Request,
  origin: TokenPurpose | null,
  outcome: "connected" | "gmail_missing" | "cancelled" | "expired" | "error",
  googleEmail: string | null = null,
  gmail = false,
) {
  const res =
    origin === "web"
      ? NextResponse.redirect(new URL(`/?google=${outcome === "connected" ? "ok" : "erreur"}`, req.url))
      : googleResultPage(outcome, googleEmail, { gmail });
  for (const name of [STATE_COOKIE, SCOPE_COOKIE]) {
    res.headers.append("set-cookie", `${name}=; Path=/api/google; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
  }
  return res;
}
