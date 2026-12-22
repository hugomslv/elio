import { beforeEach, describe, expect, it, vi } from "vitest";

// Base simulée : pending_moves vide, ou absente (migration 005 pas appliquée).
const state = { missing: false, deletes: 0, rows: [] as Record<string, string>[] };
const fail = { data: null, error: { message: 'relation "pending_moves" does not exist' } };
vi.mock("@/lib/db", () => ({
  unwrap: <T,>(res: { data: T; error: { message: string } | null }) => {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  },
  db: () => ({
    from: () => ({
      select: () => {
        const q = { eq: () => q, gte: () => q, order: async () => (state.missing ? fail : { data: state.rows, error: null }) };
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
    state.rows = [];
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

  it("« oui » à un créneau lointain : l'agenda est lu jusqu'à ce créneau pour vérifier qu'il est libre (ELIO-38)", async () => {
    const far = Date.parse("2027-02-15T09:00:00Z");
    state.rows = [{ id: "p1", task_id: "t1", title: "Dossier", new_start: new Date(far).toISOString(), new_end: new Date(far + 3_600_000).toISOString() }];
    orchestrator.openTasks.mockResolvedValue([{ id: "t1" }]);
    orchestrator.loadBusy.mockResolvedValue([{ id: "e1", title: "Examen", kind: "fixed", start: far, end: far + 7_200_000 }]);
    orchestrator.toFlex.mockReturnValue({ schoolOk: false, durationMin: 60 });
    orchestrator.applyMoves.mockClear();
    expect(await answerPendingMoves(ctx, "oui", now)).toContain("n'est plus libre");
    expect(orchestrator.loadBusy.mock.calls[0][2]).toBeGreaterThanOrEqual(far + 3_600_000);
    expect(orchestrator.applyMoves).not.toHaveBeenCalled();
  });
});
