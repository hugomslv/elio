import { NextResponse } from "next/server";
import { isCron } from "@/lib/session";
import { mailTick } from "@/lib/mail";
import { tick } from "@/lib/routines";

export const maxDuration = 300;

/**
 * Appelé toutes les 15 min (GitHub Actions, ou Vercel Cron sur le plan Pro) : lance les routines dues,
 * puis lit les nouveaux mails et envoie les rappels de colis (ELIO-18).
 */
export async function GET(req: Request) {
  if (!isCron(req)) return NextResponse.json({ error: "interdit" }, { status: 401 });
  const now = Date.now();
  const routines = await tick(now);
  // Les mails prennent le temps qui reste avant 270 s, pour finir sous la limite de 300 s de la fonction.
  const left = 270_000 - (Date.now() - now);
  const mail = (left > 10_000 ? mailTick(now, undefined, left) : Promise.resolve({ skipped: "temps" })).catch((err) => {
    console.error("mail tick failed", (err as Error).message);
    return { error: true };
  });
  return NextResponse.json({ ...routines, mail });
}
