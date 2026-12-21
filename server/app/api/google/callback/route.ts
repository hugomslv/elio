import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { db, unwrap } from "@/lib/db";
import { exchangeCode } from "@/lib/gcal";
import { currentUserId } from "@/lib/session";

/** Retour de Google : on garde le refresh token dans le profil de l'utilisateur connecté. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const userId = await currentUserId();
  const expected = (await cookies()).get("elio_oauth_state")?.value;
  const code = url.searchParams.get("code");
  if (!userId || !code || !expected || url.searchParams.get("state") !== expected) {
    return NextResponse.redirect(new URL("/?google=erreur", req.url));
  }
  const token = await exchangeCode(code, new URL("/api/google/callback", req.url).toString());
  if (!token) return NextResponse.redirect(new URL("/?google=erreur", req.url));
  unwrap(await db().from("profiles").update({ google_refresh_token: token }).eq("user_id", userId).select());
  const res = NextResponse.redirect(new URL("/?google=ok", req.url));
  res.cookies.delete("elio_oauth_state");
  return res;
}
