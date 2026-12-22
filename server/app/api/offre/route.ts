// Réponses anonymes au test de prix (/offre). L'adresse e-mail, elle, passe par /api/waitlist.

import { NextResponse } from "next/server";
import { clientIp } from "@/lib/clientIp";
import { db } from "@/lib/db";
import { testedPrices } from "@/lib/price-test";
import { parsePriceAnswer } from "@/lib/price-test-core";
import { createRateLimit } from "@/lib/rateLimit";
import { isBot } from "@/lib/variant-core";

/** Large : une classe entière peut répondre depuis le même Wi-Fi. */
const allow = createRateLimit({ max: 120, windowMs: 10 * 60_000 });
const MAX_BODY = 1_000;

const answer = (status: number, body: object) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  const prices = testedPrices();
  if (!prices.length) return answer(404, { error: "test fermé" });
  if (!allow(clientIp(req.headers) ?? "inconnue")) return answer(429, { error: "trop de réponses" });

  let body: unknown = null;
  try {
    const raw = await req.text();
    if (raw.length <= MAX_BODY) body = JSON.parse(raw);
  } catch {
    // illisible : traité comme invalide
  }
  const row = parsePriceAnswer(body);
  if (!row || !prices.includes(row.price_chf)) return answer(400, { error: "réponse invalide" });
  if (isBot(req.headers.get("user-agent"))) return answer(200, { ok: true });

  try {
    const { error } = await db().from("price_test_answers").insert(row);
    if (error) throw new Error(error.code);
  } catch (err) {
    console.error("offre", (err as Error).message);
    return answer(500, { error: "réponse non enregistrée" });
  }
  return answer(200, { ok: true });
}
