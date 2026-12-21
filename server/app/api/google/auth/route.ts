import { NextResponse } from "next/server";
import { consentUrl } from "@/lib/gcal";
import { currentUserId } from "@/lib/session";

/** Ouvre le consentement Google pour l'utilisateur connecté. */
export async function GET(req: Request) {
  if (!(await currentUserId())) return NextResponse.redirect(new URL("/login", req.url));
  // Jeton anti-CSRF : vérifié au retour, en plus de la session.
  const state = crypto.randomUUID();
  const res = NextResponse.redirect(consentUrl(new URL("/api/google/callback", req.url).toString(), state));
  res.cookies.set("elio_oauth_state", state, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/" });
  return res;
}
