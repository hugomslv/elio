import { NextResponse } from "next/server";
import { isCron } from "@/lib/session";
import { tick } from "@/lib/routines";

export const maxDuration = 300;

/** Appelé toutes les 15 min (GitHub Actions, ou Vercel Cron sur le plan Pro) : lance les routines dues. */
export async function GET(req: Request) {
  if (!isCron(req)) return NextResponse.json({ error: "interdit" }, { status: 401 });
  return NextResponse.json(await tick());
}
