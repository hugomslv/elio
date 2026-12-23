// Inscription publique à la liste d'attente. La réponse est la même que l'adresse soit nouvelle ou déjà inscrite :
// personne ne peut s'en servir pour savoir qui est sur la liste.

import { NextResponse } from "next/server";
import { clientIp } from "@/lib/clientIp";
import { db } from "@/lib/db";
import { testedPrices } from "@/lib/price-test";
import { createRateLimit } from "@/lib/rateLimit";
import { parseSignup } from "@/lib/waitlist-core";
import { waitlistOpen } from "@/lib/waitlist-form";

/** Large : une classe entière peut s'inscrire depuis le même Wi-Fi. */
const allow = createRateLimit({ max: 20, windowMs: 10 * 60_000 });
const MAX_BODY = 4_000;
/** Code Postgres : l'index unique a refusé la ligne. */
const ALREADY_THERE = "23505";

const answer = (status: number, body: object) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  if (!waitlistOpen()) return answer(404, { error: "liste d'attente fermée" });
  if (!allow(clientIp(req.headers) ?? "inconnue")) return answer(429, { error: "trop d'essais, réessaie dans quelques minutes" });

  let body: unknown = null;
  try {
    const raw = await req.text();
    if (raw.length <= MAX_BODY) body = JSON.parse(raw);
  } catch {
    // illisible : traité comme invalide
  }
  const signup = parseSignup(body, testedPrices(), Date.now());
  if (signup.kind === "invalide") return answer(400, { error: "adresse e-mail invalide" });
  if (signup.kind === "robot") return answer(200, { ok: true });

  try {
    const { row } = signup;
    let { error } = await db().from("waitlist").insert(row);
    if (error?.code === ALREADY_THERE) {
      // Déjà sur la liste, et dit maintenant oui à un prix : on note ce second accord à part, le premier reste intact.
      error =
        row.price_chf === undefined
          ? null
          : (
              await db()
                .from("waitlist")
                .update({
                  price_chf: row.price_chf,
                  price_consent_version: row.price_consent_version,
                  price_consented_at: row.price_consented_at,
                })
                .eq("email", row.email)
            ).error;
    }
    if (error) {
      console.error("waitlist", error.code); // le message pourrait contenir l'adresse
      return answer(500, { error: "inscription impossible pour le moment" });
    }
  } catch (err) {
    console.error("waitlist", (err as Error).name);
    return answer(500, { error: "inscription impossible pour le moment" });
  }
  return answer(200, { ok: true });
}
