// Test de prix, côté serveur : tirage du prix et validation des réponses. Pur.

import { createHmac } from "node:crypto";
import { z } from "zod";
import { PRICES_ALLOWED, REASONS, type PriceAnswer, type Reason } from "./price-test";

/**
 * Prix montré à ce visiteur : même principe que le test A/B de l'accueil (lib/variant-core.ts), une empreinte du jour
 * jamais conservée. Le préfixe « prix » rend les deux tirages indépendants.
 */
export function choosePrice(prices: readonly number[], v: { ip: string | null; userAgent: string | null; salt: string | undefined; now: number }): number {
  if (prices.length < 2 || !v.salt || !v.ip) return prices[0];
  const day = new Date(v.now).toISOString().slice(0, 10);
  const digest = createHmac("sha256", v.salt).update(`prix\n${day}\n${v.ip}\n${v.userAgent ?? ""}`).digest();
  return prices[digest.readUInt32BE(0) % prices.length];
}

const schema = z
  .object({
    price: z.number().refine((n) => PRICES_ALLOWED.includes(n)),
    answer: z.enum(["vue", "oui", "non", "raison"]),
    reason: z.enum(Object.keys(REASONS) as [Reason, ...Reason[]]).optional(),
    source: z.string().transform((s) => s.trim().slice(0, 100) || null).nullish().catch(null),
  })
  .refine((b) => (b.answer === "raison") === (b.reason !== undefined));

export type PriceAnswerRow = { price_chf: number; answer: PriceAnswer; reason: Reason | null; source: string | null };

export function parsePriceAnswer(body: unknown): PriceAnswerRow | null {
  const parsed = schema.safeParse(body);
  if (!parsed.success) return null;
  const { price, answer, reason, source } = parsed.data;
  return { price_chf: price, answer, reason: reason ?? null, source: source ?? null };
}
