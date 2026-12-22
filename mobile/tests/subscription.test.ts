import { describe, expect, it } from "vitest";
import { hasStripeSubscription, monthsOffered, planLine, priceLine, subscriptionUrl, trialDaysLeft } from "../lib/subscription";
import type { Subscription } from "../lib/types";

const NOW = Date.parse("2026-12-22T10:00:00Z");
const sub = (s: Partial<Subscription>): Subscription => ({
  status: "none",
  plan: null,
  trialEndsAt: null,
  currentPeriodEnd: null,
  access: true,
  ...s,
});

describe("trialDaysLeft", () => {
  it("arrondit vers le haut et ignore un essai fini ou absent", () => {
    expect(trialDaysLeft("2026-12-27T09:00:00Z", NOW)).toBe(5);
    expect(trialDaysLeft("2026-12-22T11:00:00Z", NOW)).toBe(1);
    expect(trialDaysLeft("2026-12-21T10:00:00Z", NOW)).toBeNull();
    expect(trialDaysLeft(null, NOW)).toBeNull();
    expect(trialDaysLeft("pas une date", NOW)).toBeNull();
  });
});

describe("planLine", () => {
  it("essai gratuit en cours", () => {
    expect(planLine(sub({ trialEndsAt: "2026-12-27T09:00:00Z" }), NOW)).toEqual({ text: "Elio Plus · essai, 5 jours restants", tone: "ok" });
    expect(planLine(sub({ trialEndsAt: "2026-12-22T20:00:00Z" }), NOW).text).toBe("Elio Plus · essai, 1 jour restant");
  });

  it("abonné, en essai Stripe, ou mensuel / annuel actif", () => {
    expect(planLine(sub({ status: "trialing", currentPeriodEnd: "2026-12-27T09:00:00Z" }), NOW).text).toBe("Elio Plus · essai, 5 jours restants");
    expect(planLine(sub({ status: "active", plan: "monthly" }), NOW).text).toBe("Elio Plus · mensuel");
    expect(planLine(sub({ status: "active", plan: "yearly" }), NOW).text).toBe("Elio Plus · annuel");
  });

  it("impayé, terminé", () => {
    expect(planLine(sub({ status: "past_due" }), NOW).tone).toBe("warn");
    expect(planLine(sub({ status: "past_due", access: false }), NOW).tone).toBe("off");
    expect(planLine(sub({ access: false }), NOW)).toEqual({ text: "Essai terminé", tone: "off" });
    expect(planLine(sub({ status: "canceled", access: false }), NOW).text).toBe("Abonnement terminé");
  });
});

describe("lien vers le site", () => {
  it("page de prix sans abonnement, page compte sinon", () => {
    expect(subscriptionUrl("https://elio.ch/", sub({}))).toBe("https://elio.ch/prix");
    expect(subscriptionUrl("https://elio.ch", undefined)).toBe("https://elio.ch/prix");
    expect(subscriptionUrl("https://elio.ch", sub({ status: "active" }))).toBe("https://elio.ch/compte");
    expect(hasStripeSubscription(sub({ status: "canceled" }))).toBe(false);
  });
});

describe("prix", () => {
  it("mois offerts par l'annuel", () => {
    expect(monthsOffered({ monthly: 8, yearly: 80 })).toBe(2);
    expect(monthsOffered({ monthly: 8, yearly: 96 })).toBe(0);
    expect(monthsOffered({ monthly: 0, yearly: 80 })).toBe(0);
  });

  it("prix et unité selon la formule", () => {
    const p = { monthly: 8, yearly: 80, trialDays: 7 };
    expect(priceLine(p, "monthly")).toEqual({ amount: "8", unit: "CHF / mois", note: null });
    expect(priceLine(p, "yearly")).toEqual({ amount: "80", unit: "CHF / an", note: "Soit 6.67 CHF par mois" });
    expect(priceLine({ ...p, monthly: 7.5 }, "monthly").amount).toBe("7.50");
  });
});
