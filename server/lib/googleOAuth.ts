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
  // 303 : après le POST de la page de confirmation, le navigateur part chez Google en GET.
  const res = NextResponse.redirect(consentUrl(callbackUrl(req), token), 303);
  res.cookies.set(STATE_COOKIE, token, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/api/google" });
  return res;
}

/**
 * Vérifie l'en-tête Origin d'un POST quand le navigateur l'envoie : il doit désigner ce site
 * (l'adresse de la requête, ou l'hôte transmis par le proxy devant Next). Absent : on s'en remet au jeton.
 */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (origin === null) return true;
  const allowed = new Set([new URL(req.url).origin]);
  const host = req.headers.get("x-forwarded-host")?.split(",")[0].trim();
  if (host) allowed.add(`${req.headers.get("x-forwarded-proto")?.split(",")[0].trim() ?? "https"}://${host}`);
  return allowed.has(origin);
}
