import type Stripe from "stripe";
import { describe, expect, it } from "vitest";
import {
  canApply,
  describeAccess,
  GRACE_DAYS,
  hasAccess,
  mapStripeStatus,
  patchFromSubscription,
  paywall,
  processEvent,
  subscriptionRef,
  withPastDueSince,
  type AccessFields,
  type BillingPatch,
  type Target,
  type WebhookDeps,
} from "@/lib/billing-core";

const NOW = Date.parse("2026-12-21T12:00:00Z");
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();
const profile = (p: Partial<AccessFields> = {}): AccessFields => ({
  subscription_status: "none",
  trial_ends_at: null,
  past_due_since: null,
  ...p,
});

describe("hasAccess", () => {
  it("laisse passer pendant l'essai gratuit", () => {
    expect(hasAccess(profile({ trial_ends_at: iso(NOW + DAY) }), NOW)).toBe(true);
  });

  it("bloque une fois l'essai terminé sans abonnement", () => {
    expect(hasAccess(profile({ trial_ends_at: iso(NOW - 1) }), NOW)).toBe(false);
    expect(hasAccess(profile(), NOW)).toBe(false);
  });

  it("laisse passer un abonnement actif ou en essai Stripe", () => {
    expect(hasAccess(profile({ subscription_status: "active", trial_ends_at: iso(NOW - 30 * DAY) }), NOW)).toBe(true);
    expect(hasAccess(profile({ subscription_status: "trialing" }), NOW)).toBe(true);
  });

  it(`accorde ${GRACE_DAYS} jours de grâce après un paiement refusé`, () => {
    expect(hasAccess(profile({ subscription_status: "past_due", past_due_since: iso(NOW - 2 * DAY) }), NOW)).toBe(true);
    expect(hasAccess(profile({ subscription_status: "past_due", past_due_since: iso(NOW - GRACE_DAYS * DAY) }), NOW)).toBe(false);
    expect(hasAccess(profile({ subscription_status: "past_due" }), NOW)).toBe(true);
  });

  it("bloque un abonnement résilié", () => {
    expect(hasAccess(profile({ subscription_status: "canceled" }), NOW)).toBe(false);
  });
});

describe("paywall", () => {
  it("renvoie un message en français et l'URL de la page de prix", () => {
    const body = paywall("https://elio.ch/");
    expect(body.url).toBe("https://elio.ch/prix");
    expect(body.code).toBe("subscription_required");
    expect(body.error).toMatch(/Abonne-toi/);
  });
});

describe("mapStripeStatus", () => {
  it.each([
    ["active", "active"],
    ["trialing", "trialing"],
    ["past_due", "past_due"],
    ["incomplete", "none"],
    ["incomplete_expired", "canceled"],
    ["unpaid", "canceled"],
    ["paused", "canceled"],
    ["canceled", "canceled"],
  ] as const)("%s -> %s", (stripe, elio) => {
    expect(mapStripeStatus(stripe)).toBe(elio);
  });
});

const sub = (p: { status?: Stripe.Subscription.Status; interval?: "month" | "year"; userId?: string } = {}) =>
  ({
    id: "sub_1",
    object: "subscription",
    customer: "cus_1",
    status: p.status ?? "active",
    metadata: p.userId ? { user_id: p.userId } : {},
    items: { data: [{ current_period_end: 1_800_000_000, price: { recurring: { interval: p.interval ?? "month" } } }] },
  }) as unknown as Stripe.Subscription;

describe("patchFromSubscription", () => {
  it("lit statut, formule et fin de période", () => {
    expect(patchFromSubscription(sub({ interval: "year" }))).toEqual({
      stripe_customer_id: "cus_1",
      stripe_subscription_id: "sub_1",
      subscription_status: "active",
      subscription_plan: "yearly",
      current_period_end: iso(1_800_000_000_000),
      past_due_since: null,
    });
  });

  it("ne touche pas à la date du premier échec quand le paiement est en retard", () => {
    expect(patchFromSubscription(sub({ status: "past_due" }))).not.toHaveProperty("past_due_since");
  });
});

describe("withPastDueSince", () => {
  const pastDue = patchFromSubscription(sub({ status: "past_due" }));
  it("démarre le délai de grâce au premier échec", () => {
    expect(withPastDueSince(pastDue, null, NOW).past_due_since).toBe(iso(NOW));
  });
  it("garde la date du premier échec", () => {
    expect(withPastDueSince(pastDue, iso(NOW - DAY), NOW).past_due_since).toBe(iso(NOW - DAY));
  });
});

const event = (id: string, type: string, object: unknown) => ({ id, type, data: { object } }) as unknown as Stripe.Event;

describe("subscriptionRef", () => {
  it("relie le paiement Checkout à l'utilisateur Elio", () => {
    const e = event("evt_1", "checkout.session.completed", { mode: "subscription", subscription: "sub_1", client_reference_id: "u1", customer: "cus_1" });
    expect(subscriptionRef(e)).toEqual({ subscriptionId: "sub_1", target: { userId: "u1", customerId: "cus_1" } });
  });

  it("retrouve l'abonnement d'une facture refusée", () => {
    const e = event("evt_2", "invoice.payment_failed", { customer: "cus_1", parent: { subscription_details: { subscription: "sub_1" } } });
    expect(subscriptionRef(e)?.subscriptionId).toBe("sub_1");
  });

  it("ignore les autres événements", () => {
    expect(subscriptionRef(event("evt_3", "customer.created", {}))).toBeNull();
    expect(subscriptionRef(event("evt_4", "checkout.session.completed", { mode: "payment", subscription: null }))).toBeNull();
  });
});

/** Faux Stripe + fausse base en mémoire. */
function fakeDeps(subscription: Stripe.Subscription) {
  const processed = new Set<string>();
  const applied: { target: Target; patch: BillingPatch }[] = [];
  const deps: WebhookDeps = {
    alreadyProcessed: async (id) => processed.has(id),
    markProcessed: async (id) => void processed.add(id),
    fetchSubscription: async () => subscription,
    applyPatch: async (target, patch) => void applied.push({ target, patch }),
  };
  return { deps, applied, processed };
}

describe("processEvent", () => {
  const updated = event("evt_10", "customer.subscription.updated", sub({ userId: "u1" }));

  it("applique un événement d'abonnement et le marque comme traité", async () => {
    const { deps, applied, processed } = fakeDeps(sub({ userId: "u1" }));
    expect(await processEvent(updated, deps)).toBe("applied");
    expect(applied).toHaveLength(1);
    expect(applied[0].target).toEqual({ userId: "u1", customerId: "cus_1" });
    expect(processed.has("evt_10")).toBe(true);
  });

  it("est idempotent : un événement renvoyé par Stripe n'est appliqué qu'une fois", async () => {
    const { deps, applied } = fakeDeps(sub({ userId: "u1" }));
    await processEvent(updated, deps);
    expect(await processEvent(updated, deps)).toBe("duplicate");
    expect(applied).toHaveLength(1);
  });

  it("relit l'abonnement chez Stripe plutôt que de faire confiance à l'ordre d'arrivée", async () => {
    const { deps, applied } = fakeDeps(sub({ status: "canceled", userId: "u1" }));
    await processEvent(event("evt_old", "customer.subscription.updated", sub({ status: "active", userId: "u1" })), deps);
    expect(applied[0].patch.subscription_status).toBe("canceled");
  });

  it("ne marque pas l'événement si l'écriture échoue, pour que Stripe réessaie", async () => {
    const { deps, processed } = fakeDeps(sub());
    deps.applyPatch = async () => {
      throw new Error("base indisponible");
    };
    await expect(processEvent(updated, deps)).rejects.toThrow();
    expect(processed.has("evt_10")).toBe(false);
  });

  it("ignore sans erreur les événements non gérés", async () => {
    const { deps, applied } = fakeDeps(sub());
    expect(await processEvent(event("evt_x", "customer.created", {}), deps)).toBe("ignored");
    expect(applied).toHaveLength(0);
  });
});

describe("canApply", () => {
  const patch = (p: Partial<BillingPatch> = {}): BillingPatch => ({
    stripe_customer_id: "cus_1",
    stripe_subscription_id: "sub_new",
    subscription_status: "active",
    subscription_plan: "monthly",
    current_period_end: null,
    ...p,
  });

  it("écrit l'abonnement sur un profil sans client ou du même client", () => {
    expect(canApply({ stripe_customer_id: null, stripe_subscription_id: null }, patch())).toBe("ok");
    expect(canApply({ stripe_customer_id: "cus_1", stripe_subscription_id: "sub_new" }, patch({ subscription_status: "canceled" }))).toBe("ok");
  });

  it("refuse d'écrire l'abonnement d'un autre client Stripe sur un profil", () => {
    expect(canApply({ stripe_customer_id: "cus_victime", stripe_subscription_id: null }, patch())).toBe("other_customer");
  });

  it("n'écrase pas l'abonnement en cours avec un ancien abonnement terminé", () => {
    const current = { stripe_customer_id: "cus_1", stripe_subscription_id: "sub_new" };
    expect(canApply(current, patch({ stripe_subscription_id: "sub_old", subscription_status: "canceled" }))).toBe("stale");
    expect(canApply(current, patch({ stripe_subscription_id: "sub_old", subscription_status: "none" }))).toBe("stale");
  });

  it("laisse un nouvel abonnement actif remplacer l'ancien", () => {
    const current = { stripe_customer_id: "cus_1", stripe_subscription_id: "sub_old" };
    expect(canApply(current, patch())).toBe("ok");
  });
});

describe("describeAccess", () => {
  it("compte les jours d'essai restants", () => {
    const d = describeAccess({ ...profile({ trial_ends_at: iso(NOW + 3 * DAY) }), current_period_end: null, subscription_plan: null }, NOW);
    expect(d.title).toBe("Essai gratuit en cours");
    expect(d.detail).toMatch(/Encore 3 jours/);
  });

  it("annonce un abonnement actif avec sa formule", () => {
    const d = describeAccess({ ...profile({ subscription_status: "active" }), current_period_end: iso(NOW + 10 * DAY), subscription_plan: "monthly" }, NOW);
    expect(d.title).toBe("Abonnement mensuel actif");
    expect(d.tone).toBe("ok");
  });
});
