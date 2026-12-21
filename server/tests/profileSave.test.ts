import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile } from "@/lib/db";
import { DEFAULT_SETTINGS } from "@/lib/planner";

// ELIO-15 : PATCH /api/profile fusionne les réglages en base (RPC) au lieu de réécrire tout l'objet.
const base: Profile = {
  user_id: "u1",
  first_name: "Joe",
  timezone: "Europe/Zurich",
  google_refresh_token: null,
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

// Base simulée : la ligne du profil « en base », qui peut avoir changé depuis la lecture de ctx.profile.
const store = vi.hoisted(() => ({
  row: null as unknown as Profile,
  rpc: [] as { fn: string; args: Record<string, unknown> }[],
  updates: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/db", () => ({
  unwrap: <T,>(res: { data: T; error: { message: string } | null }) => {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  },
  db: () => ({
    auth: { admin: { getUserById: async () => ({ data: { user: { email: "joe@example.com" } } }) } },
    // Comme la fonction SQL merge_profile_settings : settings || patch, puis vérification dayStart < dayEnd.
    rpc: async (fn: string, args: { p_patch: Record<string, unknown>; p_defaults: Record<string, unknown> }) => {
      store.rpc.push({ fn, args });
      const settings = { ...store.row.settings, ...args.p_patch };
      const merged = { ...args.p_defaults, ...settings } as { dayStart: string; dayEnd: string };
      if (merged.dayStart >= merged.dayEnd) {
        return { data: null, error: { code: "23514", message: "La journée doit commencer avant de finir (dayStart < dayEnd)" } };
      }
      store.row = { ...store.row, settings };
      return { data: store.row, error: null };
    },
    from: () => ({
      update: (fields: Record<string, unknown>) => ({
        eq: () => ({
          select: () => ({
            single: async () => {
              store.updates.push(fields);
              store.row = { ...store.row, ...fields };
              return { data: store.row, error: null };
            },
          }),
        }),
      }),
    }),
  }),
}));

const ctx = vi.hoisted(() => ({ profile: null as unknown as Profile }));
vi.mock("@/lib/session", () => ({ requireUser: async () => "u1", Unauthorized: class extends Error {} }));
vi.mock("@/lib/orchestrator", () => ({ loadCtx: async () => ({ userId: "u1", profile: ctx.profile }) }));
vi.mock("@/lib/hyperplanning", () => ({ checkIcalUrl: async () => null }));

const { PATCH } = await import("@/app/api/profile/route");

const patch = (body: unknown) =>
  PATCH(new Request("http://localhost/api/profile", { method: "PATCH", body: JSON.stringify(body) }));

describe("PATCH /api/profile : réglages atomiques", () => {
  beforeEach(() => {
    store.row = structuredClone(base);
    store.rpc = [];
    store.updates = [];
    ctx.profile = structuredClone(base);
  });

  it("ne renvoie à la base que le changement demandé, avec les défauts pour la vérification", async () => {
    const res = await patch({ settings: { moveMode: "ask" } });
    expect(res.status).toBe(200);
    expect(store.rpc).toEqual([
      { fn: "merge_profile_settings", args: { p_owner: "u1", p_patch: { moveMode: "ask" }, p_defaults: DEFAULT_SETTINGS } },
    ]);
    expect(store.updates).toEqual([]);
    expect((await res.json()).settings).toMatchObject({ moveMode: "ask", bufferMin: 5 });
  });

  it("deux appareils lus avant tout changement : aucun réglage n'est perdu", async () => {
    // L'appareil A change le réveil, l'appareil B (qui a lu le profil avant) change le mode de déplacement.
    await patch({ settings: { dayStart: "06:30" } });
    const res = await patch({ settings: { moveMode: "ask" } });
    expect(store.row.settings).toEqual({ bufferMin: 5, dayStart: "06:30", moveMode: "ask" });
    expect((await res.json()).settings).toMatchObject({ dayStart: "06:30", moveMode: "ask" });
  });

  it("journée incohérente une fois combinée avec un autre appareil : 400, rien n'est enregistré", async () => {
    store.row.settings = { dayEnd: "09:00" }; // écrit par un autre appareil depuis la lecture
    const res = await patch({ settings: { dayStart: "10:00" } });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/dayStart < dayEnd/);
    expect(store.row.settings).toEqual({ dayEnd: "09:00" });
  });

  it("refuse avant la base une journée incohérente déjà visible", async () => {
    const res = await patch({ settings: { dayStart: "23:00" } });
    expect(res.status).toBe(400);
    expect(store.rpc).toEqual([]);
  });

  it("marque l'introduction comme faite une seule fois, avec le prénom", async () => {
    const res = await patch({ first_name: "Léa", onboarded: true });
    expect(store.updates).toHaveLength(1);
    expect(store.updates[0]).toMatchObject({ first_name: "Léa", onboarded_at: expect.any(String) });
    expect(await res.json()).toMatchObject({ firstName: "Léa", onboarded: true });

    ctx.profile = { ...store.row };
    store.updates = [];
    await patch({ onboarded: true });
    expect(store.updates).toEqual([]);
  });
});
