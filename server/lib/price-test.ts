// Test de prix (/offre) : ce que la page et le serveur partagent. Rien n'est vendu ni encaissé.
// PRICE_TEST=5 montre un seul prix ; PRICE_TEST=5,10 en tire un au sort par visiteur ; vide : la page n'existe pas.

/** Prix mensuels qu'on a le droit de tester, en CHF. */
export const PRICES_ALLOWED: readonly number[] = [3, 5, 8, 10];

export const REASONS = {
  trop_cher: "C'est trop cher",
  pas_abonnement: "Je ne veux pas d'abonnement de plus",
  deja_equipe: "J'ai déjà une app ou une IA pour ça",
  pas_besoin: "Je n'en ai pas besoin",
  confiance: "Je ne veux pas confier mon agenda à une IA",
} as const;
export type Reason = keyof typeof REASONS;

/** « vue » : la page s'est affichée. « raison » suit un « non » et ne se compte pas comme une réponse de plus. */
export type PriceAnswer = "vue" | "oui" | "non" | "raison";
export type PriceAnswerBody = { price: number; answer: PriceAnswer; reason?: Reason; source?: string };

/** Prix à tester d'après PRICE_TEST. Une valeur inconnue est ignorée. */
export function testedPrices(raw = process.env.PRICE_TEST): number[] {
  const asked = (raw ?? "").split(",").map((s) => Number(s.trim()));
  return PRICES_ALLOWED.filter((p) => asked.includes(p));
}
