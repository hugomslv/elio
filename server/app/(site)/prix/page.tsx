import { billingEnabled, GRACE_DAYS, PRICING, TRIAL_DAYS } from "@/lib/billing-core";
import { trackSection } from "@/lib/analytics-events";
import { pageMetadata } from "@/lib/site";
import { CheckoutButton } from "../_components/CheckoutButton";

export const metadata = pageMetadata(
  "/prix",
  "Prix · Elio",
  billingEnabled()
    ? `Essaie Elio ${TRIAL_DAYS} jours gratuitement, puis ${PRICING.monthly.amount} CHF par mois, sans engagement.`
    : "Elio est gratuit pour le moment.",
);

const FEATURES = [
  "Parle-lui quand tu veux, à l'écrit ou à la voix",
  "Agenda Google rempli et recalé tout seul",
  "To-do du matin et bilan du soir",
  "Tes proches, leurs anniversaires et tes idées cadeaux",
  "Horaire HyperPlanning intégré",
];

const chf = (n: number) => (Number.isInteger(n) ? `${n}` : n.toFixed(2));

/** Première version : gratuite, rien à vendre (BILLING_ENABLED absent). */
function FreeForNow() {
  return (
    <section className="section pricing">
      <p className="eyebrow">Prix</p>
      <h1 className="section-title">Gratuit pour le moment.</h1>
      <p className="section-lead">Tout Elio est ouvert, sans carte ni abonnement.</p>
      <ul className="ticks plan-features">
        {FEATURES.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
    </section>
  );
}

export default function Pricing() {
  if (!billingEnabled()) return <FreeForNow />;
  const yearlyPerMonth = PRICING.yearly.amount / 12;
  const saved = Math.round(12 - PRICING.yearly.amount / PRICING.monthly.amount);
  return (
    <section className="section pricing">
      <p className="eyebrow">Prix</p>
      <h1 className="section-title">Simple, comme Elio.</h1>
      <p className="section-lead">
        {TRIAL_DAYS} jours gratuits pour tout essayer, sans carte. Ensuite, une seule formule avec tout dedans.
      </p>

      <div className="plans" {...trackSection("prix")}>
        <article className="plan">
          <h2>{PRICING.monthly.label}</h2>
          <p className="plan-price">
            <strong>{chf(PRICING.monthly.amount)}</strong> CHF <span>/ {PRICING.monthly.period}</span>
          </p>
          <p className="plan-note">Sans engagement, résiliable à tout moment.</p>
          <CheckoutButton plan="monthly">Choisir le mensuel</CheckoutButton>
        </article>

        <article className="plan plan-featured">
          {saved > 0 && <span className="plan-tag">{saved} mois offerts</span>}
          <h2>{PRICING.yearly.label}</h2>
          <p className="plan-price">
            <strong>{chf(PRICING.yearly.amount)}</strong> CHF <span>/ {PRICING.yearly.period}</span>
          </p>
          <p className="plan-note">Soit {chf(yearlyPerMonth)} CHF par mois.</p>
          <CheckoutButton plan="yearly" primary>
            Choisir l&apos;annuel
          </CheckoutButton>
        </article>
      </div>

      <ul className="ticks plan-features">
        {FEATURES.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>

      <p className="fine">
        Paiement sécurisé par Stripe, par carte (TWINT bientôt). Si tu t&apos;abonnes pendant ton essai, le premier paiement n&apos;a lieu
        qu&apos;à la fin de l&apos;essai. En cas de paiement refusé, Elio reste disponible {GRACE_DAYS} jours, le temps de corriger.
      </p>
    </section>
  );
}
