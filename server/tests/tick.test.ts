import { beforeEach, describe, expect, it, vi } from "vitest";

// Base simulée : chaque requête est une chaîne (select/insert/delete + filtres) résolue par `answer`.
type Op = { table: string; action: string; payload?: unknown; filters: [string, unknown][] };
const db = vi.hoisted(() => ({
  runs: [] as { owner: string; routine: string; local_date: string }[],
  people: [] as unknown[],
  insertError: null as { code?: string; message: string } | null,
  deleteError: null as { message: string } | null,
  log: [] as Op[],
}));

function answer(op: Op) {
  db.log.push(op);
  if (op.table === "routine_runs" && op.action === "select") return { data: db.runs, error: null };
  if (op.table === "routine_runs" && op.action === "insert") {
    if (db.insertError) return { data: null, error: db.insertError };
    db.runs.push(op.payload as (typeof db.runs)[number]);
    return { data: null, error: null };
  }
  if (op.table === "routine_runs" && op.action === "delete") {
    if (db.deleteError) return { data: null, error: db.deleteError };
    const f = Object.fromEntries(op.filters);
    db.runs = db.runs.filter((r) => !(r.owner === f.owner && r.routine === f.routine && r.local_date === f.local_date));
    return { data: null, error: null };
  }
  if (op.table === "people") return { data: db.people, error: null };
  return { data: [], error: null };
}

vi.mock("@/lib/db", () => {
  const query = (op: Op) => {
    const q: Record<string, unknown> = {
      then: (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(answer(op)).then(ok, ko),
    };
    for (const m of ["eq", "gte", "lt", "not", "in", "order"]) {
      q[m] = (col: string, val: unknown) => (op.filters.push([col, val]), q);
    }
    return q;
  };
  return {
    unwrap: <T,>(res: { data: T; error: { message: string } | null }) => {
      if (res.error) throw new Error(res.error.message);
      return res.data;
    },
    connectedProfiles: async () => [
      { user_id: "u1", timezone: "Europe/Zurich", settings: { morningTime: "07:00", eveningTime: "21:00" } },
    ],
    db: () => ({
      from: (table: string) => ({
        select: () => query({ table, action: "select", filters: [] }),
        insert: (payload: unknown) => query({ table, action: "insert", payload, filters: [] }),
        delete: () => query({ table, action: "delete", filters: [] }),
      }),
    }),
  };
});

const push = vi.hoisted(() => ({ notify: vi.fn() }));
vi.mock("@/lib/push", () => push);

const orchestrator = vi.hoisted(() => ({
  loadCtx: vi.fn(async (userId: string, profile: unknown) => ({ userId, profile, google: {}, settings: {} })),
  openTasks: vi.fn(async () => []),
  loadBusy: vi.fn(async () => []),
  applyMoves: vi.fn(async () => []),
  toFlex: vi.fn(),
}));
vi.mock("@/lib/orchestrator", () => orchestrator);

const { tick } = await import("@/lib/routines");

// 7 h 05 à Zurich en hiver : la to-do du matin est due.
const morning = Date.parse("2026-12-21T06:05:00Z");

describe("tick", () => {
  beforeEach(() => {
    db.runs = [];
    db.people = [];
    db.insertError = null;
    db.deleteError = null;
    db.log = [];
    push.notify.mockReset().mockResolvedValue(1);
    orchestrator.openTasks.mockReset().mockResolvedValue([]);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("envoie la to-do une fois, réserve le jour local, et ne renvoie que des compteurs", async () => {
    expect(await tick(morning)).toEqual({ ran: 1, failed: 0 });
    expect(push.notify).toHaveBeenCalledTimes(1);
    expect(db.runs).toEqual([{ owner: "u1", routine: "morning", local_date: "2026-12-21" }]);
    // Tick suivant : déjà lancé, rien ne repart.
    expect(await tick(morning + 15 * 60_000)).toEqual({ ran: 0, failed: 0 });
    expect(push.notify).toHaveBeenCalledTimes(1);
  });

  it("deux ticks qui se chevauchent : la contrainte unique fait sauter le second", async () => {
    db.insertError = { code: "23505", message: "duplicate key value violates unique constraint" };
    expect(await tick(morning)).toEqual({ ran: 0, failed: 0 });
    expect(push.notify).not.toHaveBeenCalled();
  });

  it("une erreur de réservation n'envoie rien et compte un échec", async () => {
    db.insertError = { message: "connexion perdue" };
    expect(await tick(morning)).toEqual({ ran: 0, failed: 1 });
    expect(push.notify).not.toHaveBeenCalled();
  });

  it("si la routine échoue, la réservation est retirée et le tick suivant réessaie", async () => {
    orchestrator.openTasks.mockRejectedValueOnce(new Error("Google indisponible"));
    expect(await tick(morning)).toEqual({ ran: 0, failed: 1 });
    expect(db.runs).toEqual([]);
    expect(await tick(morning + 15 * 60_000)).toEqual({ ran: 1, failed: 0 });
    expect(push.notify).toHaveBeenCalledTimes(1);
  });

  it("un retrait de réservation raté ne casse pas le tick", async () => {
    orchestrator.openTasks.mockRejectedValueOnce(new Error("Google indisponible"));
    db.deleteError = { message: "connexion perdue" };
    expect(await tick(morning)).toEqual({ ran: 0, failed: 1 });
  });

  it("to-do envoyée puis anniversaires en échec : la routine reste faite, pas de double envoi", async () => {
    db.people = [{ name: "Léa", birthday: "2000-12-21", interests: [], gift_ideas: [] }];
    push.notify.mockResolvedValueOnce(1).mockRejectedValueOnce(new Error("base indisponible"));
    expect(await tick(morning)).toEqual({ ran: 1, failed: 0 });
    expect(db.runs).toHaveLength(1);
    expect(await tick(morning + 15 * 60_000)).toEqual({ ran: 0, failed: 0 });
    expect(push.notify).toHaveBeenCalledTimes(2);
  });

  it("anniversaire du jour envoyé avec la to-do, à la date locale", async () => {
    db.people = [{ name: "Léa", birthday: "2000-12-21", interests: [], gift_ideas: [] }];
    await tick(morning);
    expect(push.notify.mock.calls.map((c) => c[1])).toEqual(["Bonjour, voici ta journée", "Anniversaire de Léa"]);
  });
});
