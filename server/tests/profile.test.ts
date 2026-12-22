import { afterEach, describe, expect, it, vi } from "vitest";
import type { Profile } from "@/lib/db";
import { looksLikeIcal } from "@/lib/hyperplanning";
import { PRICING, TRIAL_DAYS } from "@/lib/billing-core";
import { DEFAULT_SETTINGS } from "@/lib/planner";
import { LEGAL } from "@/lib/legal";
import { checkSettings, firstIssue, mergeSettings, ProfilePatch, profileView } from "@/lib/profile";

afterEach(() => vi.unstubAllEnvs());

const error = (body: unknown) => {
  const r = ProfilePatch.safeParse(body);
  return r.success ? null : firstIssue(r.error);
};

describe("PATCH /api/profile : validation", () => {
  it("accepte un changement partiel valide", () => {
    const r = ProfilePatch.parse({ first_name: "  Joe ", settings: { dayStart: "06:30", moveMode: "ask", bufferMin: 0 } });
    expect(r).toEqual({ first_name: "Joe", settings: { dayStart: "06:30", moveMode: "ask", bufferMin: 0 } });
  });

  it("accepte null pour effacer le prénom ou le lien HyperPlanning", () => {
    expect(ProfilePatch.parse({ first_name: null, hyperplanning_url: null })).toEqual({ first_name: null, hyperplanning_url: null });
  });

  it("refuse une heure mal formée", () => {
    expect(error({ settings: { dayEnd: "25:00" } })).toMatch(/HH:MM/);
    expect(error({ settings: { morningTime: "7h" } })).toMatch(/HH:MM/);
  });

  it("refuse une marge hors de 0-60", () => {
    expect(error({ settings: { bufferMin: 61 } })).toMatch(/0 à 60/);
    expect(error({ settings: { bufferMin: -5 } })).toMatch(/0 à 60/);
    expect(error({ settings: { bufferMin: 7.5 } })).toMatch(/entier/);
  });

  it("jours de repos : 1 à 7, sans doublon, au moins un jour actif", () => {
    expect(ProfilePatch.parse({ settings: { restDays: [6, 7] } })).toEqual({ settings: { restDays: [6, 7] } });
    expect(ProfilePatch.parse({ settings: { restDays: [] } })).toEqual({ settings: { restDays: [] } });
    expect(error({ settings: { restDays: [0] } })).toMatch(/inconnu/);
    expect(error({ settings: { restDays: [7, 7] } })).toMatch(/double/);
    expect(error({ settings: { restDays: [1, 2, 3, 4, 5, 6, 7] } })).toMatch(/un jour actif/);
  });

  it("refuse les valeurs inconnues de moveMode et schoolTasks", () => {
    expect(error({ settings: { moveMode: "parfois" } })).toMatch(/auto/);
    expect(error({ settings: { schoolTasks: "all" } })).toMatch(/small/);
  });

  it("refuse un repas qui finit avant de commencer", () => {
    expect(error({ settings: { meals: [{ start: "13:00", end: "12:00" }] } })).toMatch(/finir après/);
  });

  it("refuse un lien HyperPlanning qui n'est pas en https", () => {
    expect(error({ hyperplanning_url: "http://example.com/cal.ics" })).toMatch(/https/);
    expect(error({ hyperplanning_url: "pas un lien" })).toMatch(/https/);
    expect(error({ hyperplanning_url: "https://example.com/cal.ics" })).toBeNull();
  });

  it("onboarded n'accepte que true", () => {
    expect(ProfilePatch.parse({ onboarded: true })).toEqual({ onboarded: true });
    expect(error({ onboarded: false })).toMatch(/onboarded/);
    expect(error({ onboarded_at: "2026-12-21" })).toMatch(/Champ inconnu/);
  });

  it("refuse les champs inconnus (dont le refresh token Google)", () => {
    expect(error({ google_refresh_token: "x" })).toMatch(/Champ inconnu/);
    expect(error({ settings: { horizonDays: 30 } })).toMatch(/Champ inconnu/);
  });

  it("vérifie dayStart < dayEnd sur les réglages fusionnés", () => {
    expect(checkSettings(mergeSettings({ dayEnd: "08:00" }, { dayStart: "09:00" }))).toMatch(/dayStart < dayEnd/);
    expect(checkSettings(mergeSettings({}, { dayStart: "22:00" }))).toMatch(/dayStart < dayEnd/);
    expect(checkSettings(mergeSettings({ dayEnd: "23:00" }, { dayStart: "08:00" }))).toBeNull();
  });
});

describe("GET /api/profile", () => {
  const profile: Profile = {
    user_id: "u1",
    first_name: "Joe",
    timezone: "Europe/Zurich",
    google_refresh_token: "secret-refresh",
    google_calendar_id: "primary",
    hyperplanning_url: null,
    settings: { bufferMin: 5 },
    onboarded_at: null,
    stripe_customer_id: null,
    stripe_subscription_id: null,
    subscription_status: "none",
    subscription_plan: null,
    current_period_end: null,
    past_due_since: null,
    trial_ends_at: null,
  };

  it("fusionne les réglages avec les défauts et ne renvoie jamais le refresh token", () => {
    const view = profileView(profile, "joe@example.com");
    expect(view).toMatchObject({
      firstName: "Joe",
      email: "joe@example.com",
      googleConnected: true,
      hyperplanningConnected: false,
      onboarded: false,
      supportEmail: LEGAL.email.trim() || null,
    });
    expect(profileView({ ...profile, onboarded_at: "2026-12-21T08:00:00Z" }, null).onboarded).toBe(true);
    expect(view.settings).toEqual({ ...DEFAULT_SETTINGS, bufferMin: 5 });
    expect(view.settings).toMatchObject({ morningTime: "07:00", eveningTime: "21:00", moveMode: "auto", schoolTasks: "none" });
    expect(JSON.stringify(view)).not.toContain("secret-refresh");
  });

  it("donne l'état de l'abonnement et les tarifs, sans identifiant Stripe", () => {
    const now = Date.parse("2026-12-22T10:00:00Z");
    const view = profileView(
      { ...profile, stripe_customer_id: "cus_secret", stripe_subscription_id: "sub_secret", trial_ends_at: "2026-12-27T10:00:00Z" },
      null,
      now,
    );
    expect(view.subscription).toEqual({
      status: "none",
      plan: null,
      trialEndsAt: "2026-12-27T10:00:00Z",
      currentPeriodEnd: null,
      access: true,
    });
    expect(view.pricing).toEqual({ monthly: PRICING.monthly.amount, yearly: PRICING.yearly.amount, trialDays: TRIAL_DAYS });
    expect(JSON.stringify(view)).not.toContain("cus_secret");
    expect(JSON.stringify(view)).not.toContain("sub_secret");
    // Version gratuite : l'accès ne dépend pas de l'essai.
    const ended = { ...profile, trial_ends_at: "2026-12-01T00:00:00Z" };
    expect(profileView(ended, null, now).subscription.access).toBe(true);
    vi.stubEnv("BILLING_ENABLED", "1");
    expect(profileView(ended, null, now).subscription.access).toBe(false);
  });
});

describe("lien HyperPlanning", () => {
  it("reconnaît un calendrier iCal", () => {
    expect(looksLikeIcal("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n")).toBe(true);
    expect(looksLikeIcal("<!DOCTYPE html><html>Connexion</html>")).toBe(false);
  });
});
