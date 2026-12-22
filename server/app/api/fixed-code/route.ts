// Connexion par code fixe, pour l'unique compte de démonstration confié à Apple (lib/demoAccess.ts). Éteinte sans ses deux variables.
// L'app l'appelle seulement quand Supabase a refusé un code. Refus toujours identique, en texte comme en durée : porte éteinte,
// adresse inconnue, mauvais code et plafond atteint ne se distinguent pas. Ni l'adresse ni le code ne vont dans les journaux.

import { NextResponse } from "next/server";
import { clientIp } from "@/lib/clientIp";
import { demoToken } from "@/lib/demoAccess";
import { createRateLimit } from "@/lib/rateLimit";

/** Premier frein, en mémoire. Le vrai plafond est compté en base (takeDemoAttempt). */
const allow = createRateLimit({ max: 20, windowMs: 10 * 60_000 });
const MAX_BODY = 1_000;
/** Durée minimale d'un refus : le passage par la base, réservé à la bonne adresse, ne se voit pas. */
const REFUSAL_MS = 1_000;

const answer = (status: number, body: object) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function readToken(req: Request): Promise<string | null> {
  if (!allow(clientIp(req.headers) ?? "inconnue")) return null;
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY) return null;
    const body = JSON.parse(raw) as { email?: unknown; code?: unknown } | null;
    return typeof body?.email === "string" && typeof body.code === "string" ? await demoToken(body.email, body.code) : null;
  } catch (err) {
    console.error("demo-access", (err as Error).name);
    return null;
  }
}

export async function POST(req: Request) {
  const started = Date.now();
  const token = await readToken(req);
  if (token) return answer(200, { token });
  await new Promise((r) => setTimeout(r, Math.max(0, REFUSAL_MS - (Date.now() - started))));
  return answer(401, { error: "Code incorrect ou expiré." });
}
