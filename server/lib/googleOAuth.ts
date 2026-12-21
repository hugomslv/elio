// Départ commun vers le consentement Google, depuis le site (cookie) ou l'app mobile (lien à usage unique).

import { NextResponse } from "next/server";
import { consentUrl } from "./gcal";
import { issueToken } from "./googleLink";

export const STATE_COOKIE = "elio_oauth_state";

export const callbackUrl = (req: Request) => new URL("/api/google/callback", req.url).toString();

/**
 * Le state OAuth est un jeton à usage unique qui désigne l'utilisateur : le retour de Google le retrouve sans cookie de session.
 * Il est aussi posé en cookie pour vérifier que le retour arrive dans le navigateur qui est parti (anti-CSRF).
 */
export async function redirectToGoogle(req: Request, userId: string, origin: "web" | "app"): Promise<NextResponse> {
  const { token } = await issueToken(userId, origin);
  const res = NextResponse.redirect(consentUrl(callbackUrl(req), token));
  res.cookies.set(STATE_COOKIE, token, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/api/google" });
  return res;
}
