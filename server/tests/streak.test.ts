import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type FakeDb } from "./helpers/fakeDb";

const h = vi.hoisted(() => ({ db: null as unknown as FakeDb, done: [] as string[], rpc: vi.fn() }));
vi.mock("@/lib/db", async (original) => ({
  ...(await original<typeof import("@/lib/db")>()),
  db: () => ({ ...(h.db.client as object), rpc: h.rpc }),
}));

const { loadStreak, recordLateDone, recordLeftovers } = await import("@/lib/streak");
type Ctx = Parameters<typeof loadStreak>[0];

const ctx = (over: Record<string, unknown> = {}) =>
  ({ userId: "u1", profile: { timezone: "Europe/Zurich" }, settings: { restDays: [7] }, ...over }) as unknown as Ctx;
const task = (scheduled_start: string | null, owner = "u1") => ({ owner, status: "todo", scheduled_start });

// Mardi 12 janvier 2027, 18 h à Zurich.
const NOW = Date.parse("2027-01-12T17:00:00Z");

describe("série en base", () => {
  beforeEach(() => {
    h.db = fakeDb({ tasks: [], streak_days: [] });
    h.done = [];
    h.rpc.mockReset().mockImplementation(async () => ({ data: h.done, error: null }));
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("demande les jours tenus dans le fuseau de l'utilisateur", async () => {
    h.done = ["2027-01-11", "2027-01-12"];
    expect(await loadStreak(ctx(), NOW)).toMatchObject({ today: "2027-01-12", current: 2, perfectToday: true });
    expect(h.rpc).toHaveBeenCalledWith("streak_done_days", { p_owner: "u1", p_tz: "Europe/Zurich" });
  });

  it("une tâche encore à faire aujourd'hui : tenu, pas parfait ; celles des autres et de demain ne comptent pas", async () => {
    h.done = ["2027-01-12"];
    h.db.tables.tasks = [task("2027-01-12T22:30:00Z", "u2"), task("2027-01-12T23:00:00Z"), task(null)];
    expect((await loadStreak(ctx(), NOW)).perfectToday).toBe(true); // 23:00 UTC = minuit à Zurich, donc demain
    h.db.tables.tasks.push(task("2027-01-12T22:59:00Z"));
    expect(await loadStreak(ctx(), NOW)).toMatchObject({ heldToday: true, perfectToday: false });
  });

  it("sans bilan du soir, une tâche restée dans le passé compte ; le dimanche est au repos", async () => {
    h.done = ["2027-01-09"];
    h.db.tables.tasks = [task("2027-01-10T10:00:00Z"), task("2027-01-11T10:00:00Z")];
    expect(await loadStreak(ctx(), NOW)).toMatchObject({ current: 1, jokers: 1, days: { "2027-01-09": "perfect", "2027-01-11": "joker" } });
  });

  it("un jour fini est noté : cocher la vieille tâche ensuite ne réécrit pas le passé", async () => {
    h.done = ["2027-01-09"];
    h.db.tables.tasks = [task("2027-01-11T10:00:00Z")];
    await loadStreak(ctx(), NOW);
    h.db.tables.tasks = [];
    h.done.push("2027-01-12");
    expect(await loadStreak(ctx(), NOW)).toMatchObject({ current: 2, jokers: 1, days: { "2027-01-11": "joker" } });
  });

  it("à minuit et demi, la veille peut encore être sauvée et n'est pas notée", async () => {
    h.done = ["2027-01-11"];
    h.db.tables.tasks = [task("2027-01-12T10:00:00Z")];
    const night = Date.parse("2027-01-12T23:30:00Z");
    expect(await loadStreak(ctx(), night)).toMatchObject({ today: "2027-01-13", current: 1, jokers: 2 });
    await recordLateDone(ctx(), "2027-01-12T10:00:00Z", night);
    expect(h.db.tables.streak_days).toEqual([]);
    await recordLateDone(ctx(), "2027-01-12T10:00:00Z", night + 4 * 3600_000);
    expect(h.db.tables.streak_days).toMatchObject([{ day: "2027-01-12", rest: false }]);
  });

  it("le repos enregistré le jour même l'emporte sur le réglage actuel", async () => {
    h.done = ["2027-01-09"];
    h.db.tables.streak_days = [{ owner: "u1", day: "2027-01-10", rest: true }, { owner: "u2", day: "2027-01-11", rest: false }];
    expect(await loadStreak(ctx({ settings: { restDays: [] } }), NOW)).toMatchObject({ current: 1, jokers: 2 });
  });

  it("recordLeftovers garde un jour une seule fois, avec son repos", async () => {
    const starts = ["2027-01-10T10:00:00Z", "2027-01-10T15:00:00Z", "2027-01-12T10:00:00Z", null];
    await recordLeftovers(ctx(), starts);
    await recordLeftovers(ctx({ settings: { restDays: [] } }), starts);
    expect(h.db.tables.streak_days.map(({ owner, day, rest }) => ({ owner, day, rest }))).toEqual([
      { owner: "u1", day: "2027-01-10", rest: true },
      { owner: "u1", day: "2027-01-12", rest: false },
    ]);
  });

  it("recordLeftovers ne fait jamais échouer le bilan du soir", async () => {
    h.db = { tables: {}, client: { from: () => { throw new Error("panne"); } } };
    await expect(recordLeftovers(ctx(), ["2027-01-12T10:00:00Z"])).resolves.toBeUndefined();
  });
});
