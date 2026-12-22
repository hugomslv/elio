// Logique pure de l'abonnement côté app (ELIO-46) : ligne d'état des réglages, prix affichés, lien vers le site.
// Le paiement se fait sur le site (Stripe) : l'app n'achète rien elle-même et ne garde aucun prix en dur.

import type { Pricing, Subscription } from "./types";

const DAY = 86_400_000;

export type PlanChoice = "monthly" | "yearly";
export type Tone = "ok" | "warn" | "off";

/** Jours d'essai restants (arrondis vers le haut), ou null si l'essai est fini ou inconnu. */
export function trialDaysLeft(end: string | null, now: number): number | null {
  if (!end) return null;
  const ms = Date.parse(end) - now;
  return Number.isFinite(ms) && ms > 0 ? Math.ceil(ms / DAY) : null;
}

const daysLeft = (n: number) => `${n} jour${n > 1 ? "s" : ""} restant${n > 1 ? "s" : ""}`;

/** Ligne sous le prénom, dans la carte du haut des réglages : « Elio Plus · essai, 5 jours restants ». */
export function planLine(sub: Subscription, now: number): { text: string; tone: Tone } {
  switch (sub.status) {
    case "active":
      return { text: `Elio Plus · ${sub.plan === "yearly" ? "annuel" : sub.plan === "monthly" ? "mensuel" : "actif"}`, tone: "ok" };
    case "trialing": {
      const n = trialDaysLeft(sub.currentPeriodEnd, now);
      return { text: n ? `Elio Plus · essai, ${daysLeft(n)}` : "Elio Plus · essai", tone: "ok" };
    }
    case "past_due":
      return { text: "Paiement refusé · à mettre à jour", tone: sub.access ? "warn" : "off" };
  }
  const n = trialDaysLeft(sub.trialEndsAt, now);
  if (n) return { text: `Elio Plus · essai, ${daysLeft(n)}`, tone: "ok" };
  return { text: sub.status === "canceled" ? "Abonnement terminé" : "Essai terminé", tone: "off" };
}

/** Un abonnement Stripe existe : on le gère sur la page Mon compte plutôt que d'en choisir un. */
export function hasStripeSubscription(sub: Subscription | undefined): boolean {
  return !!sub && (sub.status === "active" || sub.status === "trialing" || sub.status === "past_due");
}

/** Page du site à ouvrir depuis l'écran Abonnement. */
export function subscriptionUrl(siteUrl: string, sub: Subscription | undefined): string {
  return `${siteUrl.replace(/\/+$/, "")}${hasStripeSubscription(sub) ? "/compte" : "/prix"}`;
}

/** Mois offerts par l'annuel par rapport à douze mensualités (0 si aucun). */
export function monthsOffered(p: Pick<Pricing, "monthly" | "yearly">): number {
  if (p.monthly <= 0) return 0;
  return Math.max(0, Math.round(12 - p.yearly / p.monthly));
}

const chf = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

/** Prix en grand et son unité, pour la formule choisie. */
export function priceLine(p: Pricing, plan: PlanChoice): { amount: string; unit: string; note: string | null } {
  if (plan === "monthly") return { amount: chf(p.monthly), unit: "CHF / mois", note: null };
  return { amount: chf(p.yearly), unit: "CHF / an", note: `Soit ${chf(Math.round((p.yearly / 12) * 100) / 100)} CHF par mois` };
}
