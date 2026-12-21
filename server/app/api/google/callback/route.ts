import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { db, unwrap } from "@/lib/db";
import { exchangeCode } from "@/lib/gcal";
import { consumeToken, type TokenPurpose } from "@/lib/googleLink";
import { callbackUrl, STATE_COOKIE } from "@/lib/googleOAuth";
import { googleResultPage } from "@/lib/googlePage";

/**
 * Retour de Google : le state désigne l'utilisateur (pas besoin du cookie de session, absent du navigateur
 * ouvert par l'app). On garde le refresh token dans son profil.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const state = url.searchParams.get("state");
  const expected = (await cookies()).get(STATE_COOKIE)?.value;
  const flow = state && state === expected ? await consumeToken(state, ["web", "app"]) : null;
  if (!flow) return done(req, null, "expired");

  const code = url.searchParams.get("code");
  if (!code) return done(req, flow.purpose, url.searchParams.get("error") === "access_denied" ? "cancelled" : "error");

  let account: Awaited<ReturnType<typeof exchangeCode>> | undefined;
  try {
    account = await exchangeCode(code, callbackUrl(req));
  } catch (err) {
    console.error(err);
  }
  if (!account?.refreshToken) return done(req, flow.purpose, "error");
  unwrap(await db().from("profiles").update({ google_refresh_token: account.refreshToken }).eq("user_id", flow.userId).select("user_id"));
  return done(req, flow.purpose, "connected", account.email);
}

/**
 * Le site revient sur l'accueil ; l'app reçoit une page qui renvoie vers elio:// et affiche le compte Google relié,
 * pour qu'on voie tout de suite si ce n'est pas le bon.
 */
function done(
  req: Request,
  origin: TokenPurpose | null,
  outcome: "connected" | "cancelled" | "expired" | "error",
  googleEmail: string | null = null,
) {
  const res =
    origin === "web"
      ? NextResponse.redirect(new URL(`/?google=${outcome === "connected" ? "ok" : "erreur"}`, req.url))
      : googleResultPage(outcome, googleEmail);
  res.headers.append("set-cookie", `${STATE_COOKIE}=; Path=/api/google; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
  return res;
}
