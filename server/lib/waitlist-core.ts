// Liste d'attente, côté serveur : validation de ce que le formulaire envoie et ligne écrite en base. Pur.

import { z } from "zod";
import type { Variant } from "./landing-types";
import { PRICES_ALLOWED } from "./price-test";
import { CONSENT_TEXTS, HONEYPOT, type ConsentVersion } from "./waitlist-form";

/** Provenance : facultative, coupée si trop longue. Un détail illisible ne doit jamais faire perdre une inscription. */
const detail = z
  .string()
  .transform((s) => s.trim().slice(0, 100) || null)
  .nullish()
  .catch(null)
  .transform((s) => s ?? null);

const schema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  consent: z.enum(Object.keys(CONSENT_TEXTS) as [ConsentVersion, ...ConsentVersion[]]),
  variant: z.enum(["a", "b"]).nullish().catch(null),
  /** Prix accepté sur /offre. Un montant inconnu est ignoré : l'inscription compte quand même. */
  price: z.number().refine((n) => PRICES_ALLOWED.includes(n)).optional().catch(undefined),
  source: detail,
  utm_source: detail,
  utm_medium: detail,
  utm_campaign: detail,
  utm_content: detail,
  utm_term: detail,
  [HONEYPOT]: z.string().optional(),
});

export type WaitlistRow = {
  email: string;
  variant: Variant | null;
  source: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  utm_term: string | null;
  consent_version: ConsentVersion;
  consent_text: string;
  /** Présent seulement pour une inscription venue de /offre : la liste d'attente marche donc sans la migration 020. */
  price_chf?: number;
};

export type ParsedSignup = { kind: "ok"; row: WaitlistRow } | { kind: "robot" } | { kind: "invalide" };

export function parseSignup(body: unknown): ParsedSignup {
  const trap = (body as Record<string, unknown> | null)?.[HONEYPOT];
  if (typeof trap === "string" && trap.trim()) return { kind: "robot" };
  const parsed = schema.safeParse(body);
  if (!parsed.success) return { kind: "invalide" };
  const { email, consent, variant, price, source, utm_source, utm_medium, utm_campaign, utm_content, utm_term } = parsed.data;
  return {
    kind: "ok",
    row: {
      email,
      variant: variant ?? null,
      source,
      utm_source,
      utm_medium,
      utm_campaign,
      utm_content,
      utm_term,
      consent_version: consent,
      consent_text: CONSENT_TEXTS[consent],
      ...(price !== undefined && { price_chf: price }),
    },
  };
}
