import { beforeEach, describe, expect, it, vi } from "vitest";

// Base simulée : chaque requête est une chaîne (select/insert/delete + filtres) résolue par `answer`.
type Op = { table: string; action: string; payload?: unknown; filters: [string, unknown][] };
const db = vi.hoisted(() => ({
  runs: [] as { owner: string; routine: string; local_date: string }[],
  people: [] as unknown[],
  insertError: null as { code?: string; message: string } | null,
  deleteError: null as { message: string } | null,
  log: [] as Op[],
  profiles: [] as { user_id: string; timezone: string; settings: Record<string, string> }[],
  pages: [] as { after: string | null; limit: number }[],
}));

const profile = (user_id: string) => ({
  user_id,
  timezone: "Europe/Zurich",
  settings: { morningTime: "07:00", eveningTime: "21:00" },
});

function answer(op: Op) {
  db.log.push(op);
  if (op.table === "routine_runs" && op.action === "select") {
    const owners = op.filters.find(([c]) => c === "owner")?.[1] as string[];
    return { data: db.runs.filter((r) => owners.includes(r.owner)), error: null };
  }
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
    connectedProfilesPage: async (after: string | null, limit: number) => {
      db.pages.push({ after, limit });
      const sorted = [...db.profiles].sort((a, b) => a.user_id.localeCompare(b.user_id));
      return sorted.filter((p) => after === null || p.user_id > after).slice(0, limit);
    },
    db: () => ({
      from: (table: string) => ({
        select: () => query({ table, action: "select", filters: [] }),
        insert: (payload: unknown) => query({ table, action: "insert", payload, filters: [] }),
        delete: () => query({ table, action: "delete", filters: [] }),
      }),
    }),
  };
});

const push = vi.hoisted(() => ({ notify: vi.fn(), checkReceipts: vi.fn() }));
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
const receipts = { checked: 0, pruned: 0 };
/** Bilan attendu d'un tick qui a vu tous les comptes. */
const done = (ran: number, failed: number) => ({ ran, failed, incomplete: false, receipts });

describe("tick", () => {
  beforeEach(() => {
    db.runs = [];
    db.people = [];
    db.insertError = null;
    db.deleteError = null;
    db.log = [];
    db.profiles = [profile("u1")];
    db.pages = [];
    push.notify.mockReset().mockResolvedValue(1);
    push.checkReceipts.mockReset().mockResolvedValue(receipts);
    orchestrator.openTasks.mockReset().mockResolvedValue([]);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("envoie la to-do une fois, réserve le jour local, et ne renvoie que des compteurs", async () => {
    expect(await tick(morning)).toEqual(done(1, 0));
    expect(push.notify).toHaveBeenCalledTimes(1);
    expect(db.runs).toEqual([{ owner: "u1", routine: "morning", local_date: "2026-12-21" }]);
    // Tick suivant : déjà lancé, rien ne repart.
    expect(await tick(morning + 15 * 60_000)).toEqual(done(0, 0));
    expect(push.notify).toHaveBeenCalledTimes(1);
  });

  it("deux ticks qui se chevauchent : la contrainte unique fait sauter le second", async () => {
    db.insertError = { code: "23505", message: "duplicate key value violates unique constraint" };
    expect(await tick(morning)).toEqual(done(0, 0));
    expect(push.notify).not.toHaveBeenCalled();
  });

  it("une erreur de réservation n'envoie rien et compte un échec", async () => {
    db.insertError = { message: "connexion perdue" };
    expect(await tick(morning)).toEqual(done(0, 1));
    expect(push.notify).not.toHaveBeenCalled();
  });

  it("si la routine échoue, la réservation est retirée et le tick suivant réessaie", async () => {
    orchestrator.openTasks.mockRejectedValueOnce(new Error("Google indisponible"));
    expect(await tick(morning)).toEqual(done(0, 1));
    expect(db.runs).toEqual([]);
    expect(await tick(morning + 15 * 60_000)).toEqual(done(1, 0));
    expect(push.notify).toHaveBeenCalledTimes(1);
  });

  it("un retrait de réservation raté ne casse pas le tick", async () => {
    orchestrator.openTasks.mockRejectedValueOnce(new Error("Google indisponible"));
    db.deleteError = { message: "connexion perdue" };
    expect(await tick(morning)).toEqual(done(0, 1));
  });

  it("to-do envoyée puis anniversaires en échec : la routine reste faite, pas de double envoi", async () => {
    db.people = [{ name: "Léa", birthday: "2000-12-21", interests: [], gift_ideas: [] }];
    push.notify.mockResolvedValueOnce(1).mockRejectedValueOnce(new Error("base indisponible"));
    expect(await tick(morning)).toEqual(done(1, 0));
    expect(db.runs).toHaveLength(1);
    expect(await tick(morning + 15 * 60_000)).toEqual(done(0, 0));
    expect(push.notify).toHaveBeenCalledTimes(2);
  });

  it("anniversaire du jour envoyé avec la to-do, à la date locale", async () => {
    db.people = [{ name: "Léa", birthday: "2000-12-21", interests: [], gift_ideas: [] }];
    await tick(morning);
    expect(push.notify.mock.calls.map((c) => c[1])).toEqual(["Bonjour, voici ta journée", "Anniversaire de Léa"]);
  });

  it("deux semaines avant : ni goûts ni idées cadeaux sur l'écran verrouillé", async () => {
    db.people = [{ name: "Léa", birthday: "2000-01-04", interests: ["escalade"], gift_ideas: ["un pull"] }];
    await tick(morning);
    const [, title, body] = push.notify.mock.calls[1] as string[];
    expect(title).toBe("Anniversaire de Léa dans 2 semaines");
    expect(body).toBe("C'est le 04.01. Tu veux lui préparer quelque chose ?");
  });

  it("parcourt les comptes page par page, sans en oublier", async () => {
    db.profiles = ["u5", "u2", "u4", "u1", "u3"].map(profile);
    expect(await tick(morning, { pageSize: 2, concurrency: 2 })).toEqual(done(5, 0));
    expect(db.pages).toEqual([
      { after: null, limit: 2 },
      { after: "u2", limit: 2 },
      { after: "u4", limit: 2 },
    ]);
    expect(push.notify).toHaveBeenCalledTimes(5);
  });

  it("s'arrête proprement à la fin du budget et reprend au tick suivant", async () => {
    db.profiles = ["u1", "u2", "u3", "u4", "u5"].map(profile);
    // Horloge factice : chaque lecture avance d'une seconde ; budget de 3 s.
    let t = 0;
    const clock = () => (t += 1000);
    const first = await tick(morning, { budgetMs: 3000, pageSize: 10, concurrency: 2, clock });
    expect(first).toMatchObject({ ran: 2, failed: 0, incomplete: true });
    // Les reçus sont lus même quand le tick est incomplet.
    expect(push.checkReceipts).toHaveBeenCalledTimes(1);

    const second = await tick(morning + 15 * 60_000, { pageSize: 10, concurrency: 2 });
    expect(second).toEqual(done(3, 0));
    expect(push.notify).toHaveBeenCalledTimes(5);
    expect(new Set(db.runs.map((r) => r.owner))).toEqual(new Set(["u1", "u2", "u3", "u4", "u5"]));
  });

  it("une erreur sur les reçus ne fait pas échouer le tick", async () => {
    push.checkReceipts.mockRejectedValueOnce(new Error("Expo indisponible"));
    expect(await tick(morning)).toEqual({ ran: 1, failed: 0, incomplete: false, receipts: null });
  });
});
