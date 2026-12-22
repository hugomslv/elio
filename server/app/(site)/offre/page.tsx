import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { clientIp } from "@/lib/clientIp";
import { testedPrices } from "@/lib/price-test";
import { choosePrice } from "@/lib/price-test-core";
import { pageMetadata } from "@/lib/site";
import { waitlistOpen } from "@/lib/waitlist-form";
import { PriceQuestion } from "../_components/PriceQuestion";

export const metadata = pageMetadata("/offre", "Tu paierais pour Elio ? · Elio", "Elio n'est pas encore en vente. On te demande ton avis sur son prix.");

/** PRICE_TEST se lit à chaque visite : sinon la page serait figée en 404 au build quand le test est éteint. */
export const dynamic = "force-dynamic";

/** Test de prix : une question, aucun paiement. Éteint tant que PRICE_TEST est vide (docs/test-de-prix.md). */
export default async function Offer({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const prices = testedPrices();
  // Sans liste d'attente, un « oui » n'aurait nulle part où laisser son adresse.
  if (!prices.length || !waitlistOpen()) notFound();
  const [params, h] = await Promise.all([searchParams, headers()]);
  const salt = process.env.LANDING_AB_SALT;
  if (prices.length > 1 && !salt) console.error("LANDING_AB_SALT manque : /offre ne montre que le premier prix");
  const price = choosePrice(prices, { ip: clientIp(h), userAgent: h.get("user-agent"), salt, now: Date.now() });

  return (
    <section className="section section-narrow pricing offer">
      <p className="eyebrow">On te demande ton avis</p>
      <h1 className="section-title">Tu paierais {price} CHF par mois pour Elio ?</h1>
      <p className="section-lead">
        Elio n&apos;est pas encore en vente, et sa première version sera gratuite. On veut savoir s&apos;il vaudrait ce prix pour toi
        ensuite. Il n&apos;y a rien à payer ici.
      </p>
      <PriceQuestion price={price} preview={params.apercu !== undefined} />
      {prices.length > 1 && <p className="fine">Nous comparons plusieurs prix : quelqu&apos;un d&apos;autre peut en voir un différent.</p>}
    </section>
  );
}
