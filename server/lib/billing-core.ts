// Logique d'abonnement pure (sans réseau ni base) : qui a accès, comment lire un abonnement Stripe,
// et comment traiter un événement Stripe une seule fois. Les appels réels sont dans lib/billing.ts.

import type Stripe from "stripe";
import type { Billing, SubscriptionStatus } from "./db";

const DAY = 86_400_000;

/** Tarifs affichés sur le site. Montants en CHF, à confirmer par joe avant le lancement. */
export const PRICING = {
  monthly: { amount: 8, label: "Mensuel", period: "mois" },
  yearly: { amount: 80, label: "Annuel", period: "an" },
} as const;

export type Plan = keyof typeof PRICING;

export const TRIAL_DAYS = 7;
/** Jours pendant lesquels Elio reste utilisable après un paiement refusé, le temps de corriger. */
export const GRACE_DAYS = 3;

export type AccessFields = Pick<Billing, "subscription_status" | "trial_ends_at" | "past_due_since">;

/** Elio répond si l'essai court encore, si l'abonnement est actif, ou pendant le délai de grâce d'un impayé. */
export function hasAccess(p: AccessFields, now: number): boolean {
  if (p.trial_ends_at && Date.parse(p.trial_ends_at) > now) return true;
  switch (p.subscription_status) {
    case "active":
    case "trialing":
      return true;
    case "past_due":
      // Sans date de premier échec, on laisse passer : le webhook invoice.payment_failed la remplira.
      return !p.past_due_since || now < Date.parse(p.past_due_since) + GRACE_DAYS * DAY;
    default:
      return false;
  }
}

/**
 * Abonnement en service ? Non par défaut : la première version d'Elio est gratuite pour tout le monde.
 * BILLING_ENABLED=1 rétablit l'essai, le blocage à la fin de l'essai et la vente sur le site.
 */
export const billingEnabled = () => process.env.BILLING_ENABLED === "1";

/** Elio répond à ce compte : toujours tant que l'abonnement n'est pas en service, sinon selon hasAccess. */
export const canUseElio = (p: AccessFields, now: number): boolean => !billingEnabled() || hasAccess(p, now);

/** Réponse renvoyée par l'API (402) quand l'essai et l'abonnement sont terminés. */
export function paywall(siteUrl: string) {
  return {
    error: "Ton essai gratuit est terminé. Abonne-toi pour continuer à parler à Elio : ton agenda, tes tâches et tes proches t'attendent.",
    code: "subscription_required",
    url: `${siteUrl.replace(/\/$/, "")}/prix`,
  };
}

/** Traduit le statut Stripe dans les 5 états d'Elio. */
export function mapStripeStatus(status: Stripe.Subscription.Status): SubscriptionStatus {
  switch (status) {
    case "active":
    case "trialing":
    case "past_due":
      return status as SubscriptionStatus;
    case "incomplete": // premier paiement pas encore confirmé
      return "none";
    default: // canceled, unpaid (relances épuisées), incomplete_expired, paused (fin d'essai sans moyen de paiement)
      return "canceled";
  }
}

export type BillingPatch = Pick<
  Billing,
  "stripe_subscription_id" | "subscription_status" | "subscription_plan" | "current_period_end"
> & { stripe_customer_id: string; past_due_since?: string | null };

/** Ce qu'on écrit sur le profil à partir d'un abonnement Stripe. */
export function patchFromSubscription(sub: Stripe.Subscription): BillingPatch {
  const item = sub.items.data[0];
  const interval = item?.price.recurring?.interval;
  const status = mapStripeStatus(sub.status);
  return {
    stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
    stripe_subscription_id: sub.id,
    subscription_status: status,
    subscription_plan: interval === "year" ? "yearly" : interval === "month" ? "monthly" : null,
    current_period_end: item ? new Date(item.current_period_end * 1000).toISOString() : null,
    ...(status === "past_due" ? {} : { past_due_since: null }),
  };
}

/** Le délai de grâce part du premier échec : on garde la date déjà connue. */
export function withPastDueSince(patch: BillingPatch, known: string | null, now: number): BillingPatch {
  if (patch.subscription_status !== "past_due") return patch;
  return { ...patch, past_due_since: known ?? new Date(now).toISOString() };
}

/** Ce que le webhook relit sur le profil avant d'y écrire un abonnement. */
export type CurrentBilling = Pick<Billing, "stripe_customer_id" | "stripe_subscription_id">;

/**
 * Un abonnement Stripe ne s'écrit que sur le profil de son propre client Stripe :
 * - un profil déjà relié à un autre client n'est jamais modifié (pas de détournement d'abonnement) ;
 * - un ancien abonnement terminé ne doit pas écraser l'abonnement en cours (réabonnement après résiliation).
 */
export function canApply(current: CurrentBilling, patch: BillingPatch): "ok" | "other_customer" | "stale" {
  if (current.stripe_customer_id && current.stripe_customer_id !== patch.stripe_customer_id) return "other_customer";
  const live = patch.subscription_status === "active" || patch.subscription_status === "trialing" || patch.subscription_status === "past_due";
  if (current.stripe_subscription_id && current.stripe_subscription_id !== patch.stripe_subscription_id && !live) return "stale";
  return "ok";
}

/** Qui est concerné par l'événement : l'utilisateur Elio s'il est connu, sinon le client Stripe. */
export type Target = { userId: string | null; customerId: string | null };

export type WebhookDeps = {
  alreadyProcessed(eventId: string): Promise<boolean>;
  markProcessed(eventId: string, type: string): Promise<void>;
  fetchSubscription(id: string): Promise<Stripe.Subscription>;
  applyPatch(target: Target, patch: BillingPatch): Promise<void>;
};

export const HANDLED_EVENTS = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.payment_failed",
] as const;

const idOf = (x: string | { id: string } | null | undefined) => (x == null ? null : typeof x === "string" ? x : x.id);

/** L'abonnement et la cible désignés par un événement, ou null si l'événement ne nous concerne pas. */
export function subscriptionRef(event: Stripe.Event): { subscriptionId: string; target: Target } | null {
  switch (event.type) {
    case "checkout.session.completed": {
      const s = event.data.object;
      const subscriptionId = s.mode === "subscription" ? idOf(s.subscription) : null;
      return subscriptionId ? { subscriptionId, target: { userId: s.client_reference_id, customerId: idOf(s.customer) } } : null;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const sub = event.data.object;
      return { subscriptionId: sub.id, target: { userId: sub.metadata?.user_id ?? null, customerId: idOf(sub.customer) } };
    }
    case "invoice.payment_failed": {
      const inv = event.data.object;
      const subscriptionId = idOf(inv.parent?.subscription_details?.subscription);
      return subscriptionId ? { subscriptionId, target: { userId: null, customerId: idOf(inv.customer) } } : null;
    }
    default:
      return null;
  }
}

/**
 * Traite un événement Stripe une seule fois.
 * L'événement sert de signal : on relit l'abonnement chez Stripe, ce qui rend l'ordre d'arrivée sans importance.
 */
export async function processEvent(event: Stripe.Event, deps: WebhookDeps): Promise<"duplicate" | "ignored" | "applied"> {
  if (await deps.alreadyProcessed(event.id)) return "duplicate";
  const ref = subscriptionRef(event);
  if (ref) {
    const sub = await deps.fetchSubscription(ref.subscriptionId);
    const patch = patchFromSubscription(sub);
    await deps.applyPatch({ userId: sub.metadata?.user_id || ref.target.userId, customerId: patch.stripe_customer_id }, patch);
  }
  // Marqué seulement après succès : en cas d'erreur, Stripe renverra l'événement et on réessaiera.
  await deps.markProcessed(event.id, event.type);
  return ref ? "applied" : "ignored";
}

/** Libellé de l'état du compte pour la page /compte. */
export function describeAccess(p: AccessFields & Pick<Billing, "current_period_end" | "subscription_plan">, now: number) {
  const date = (iso: string) => new Date(iso).toLocaleDateString("fr-CH", { day: "numeric", month: "long", year: "numeric" });
  const plan = p.subscription_plan ? ` ${PRICING[p.subscription_plan].label.toLowerCase()}` : "";
  switch (p.subscription_status) {
    case "active":
      return { tone: "ok", title: `Abonnement${plan} actif`, detail: p.current_period_end ? `Prochain renouvellement le ${date(p.current_period_end)}.` : "" } as const;
    case "trialing":
      return { tone: "ok", title: `Abonnement${plan} en période d'essai`, detail: p.current_period_end ? `Premier paiement le ${date(p.current_period_end)}.` : "" } as const;
    case "past_due":
      return {
        tone: hasAccess(p, now) ? "warn" : "off",
        title: "Paiement refusé",
        detail: `Mets à jour ton moyen de paiement : Elio reste disponible ${GRACE_DAYS} jours après l'échec.`,
      } as const;
  }
  if (p.trial_ends_at && Date.parse(p.trial_ends_at) > now) {
    const days = Math.ceil((Date.parse(p.trial_ends_at) - now) / DAY);
    return { tone: "ok", title: "Essai gratuit en cours", detail: `Encore ${days} jour${days > 1 ? "s" : ""}, jusqu'au ${date(p.trial_ends_at)}.` } as const;
  }
  return {
    tone: "off",
    title: p.subscription_status === "canceled" ? "Abonnement terminé" : "Essai terminé",
    detail: "Choisis une offre pour continuer à utiliser Elio.",
  } as const;
}
