import { NextResponse } from "next/server";
import { redirectToGoogle } from "@/lib/googleOAuth";
import { currentUserId } from "@/lib/session";

/** Ouvre le consentement Google pour l'utilisateur connecté au site. */
export async function GET(req: Request) {
  const userId = await currentUserId();
  if (!userId) return NextResponse.redirect(new URL("/login", req.url));
  return redirectToGoogle(req, userId, "web");
}
