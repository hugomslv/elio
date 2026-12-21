import { beforeEach, describe, expect, it, vi } from "vitest";

// Base simulée : pending_moves vide, ou absente (migration 005 pas appliquée).
const state = { missing: false, deletes: 0 };
const fail = { data: null, error: { message: 'relation "pending_moves" does not exist' } };
vi.mock("@/lib/db", () => ({
  unwrap: <T,>(res: { data: T; error: { message: string } | null }) => {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  },
  db: () => ({
    from: () => ({
      select: () => {
        const q = { eq: () => q, gte: () => q, order: async () => (state.missing ? fail : { data: [], error: null }) };
        return q;
      },
      delete: () => ({
        eq: () => ({ select: async () => (state.deletes++, state.missing ? fail : { data: [], error: null }) }),
      }),
    }),
  }),
}));
const orchestrator = vi.hoisted(() => ({ applyMoves: vi.fn(), loadBusy: vi.fn(), openTasks: vi.fn(), toFlex: vi.fn() }));
vi.mock("@/lib/orchestrator", () => orchestrator);

const { answerPendingMoves } = await import("@/lib/pendingMoves");
const { DEFAULT_SETTINGS } = await import("@/lib/planner");

const ctx = { userId: "u1", profile: {}, google: null, settings: DEFAULT_SETTINGS } as never;
const now = Date.parse("2026-12-21T10:00:00Z");

describe("answerPendingMoves", () => {
  beforeEach(() => {
    state.missing = false;
    state.deletes = 0;
  });

  it.each(["oui", "non", "Ajoute sport demain à 18h"])("table vide : « %s » part chez Claude", async (text) => {
    expect(await answerPendingMoves(ctx, text, now)).toBeNull();
    expect(state.deletes).toBe(1);
    expect(orchestrator.applyMoves).not.toHaveBeenCalled();
  });

  it("table absente : le message part quand même chez Claude", async () => {
    state.missing = true;
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await answerPendingMoves(ctx, "oui", now)).toBeNull();
    expect(await answerPendingMoves(ctx, "Ajoute sport demain", now)).toBeNull();
  });
});
