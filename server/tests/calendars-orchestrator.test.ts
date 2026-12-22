import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type FakeDb } from "./helpers/fakeDb";
import type { Busy } from "@/lib/planner";
import type { CalendarProvider, ProviderId } from "@/lib/calendars/types";

const state = vi.hoisted(() => ({ db: null as unknown as FakeDb, providers: {} as Record<string, CalendarProvider> }));
vi.mock("@/lib/db", () => ({
  db: () => state.db.client,
  unwrap: <T,>(res: { data: T; error: { message: string } | null }) => {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  },
}));
vi.mock("@/lib/calendars/google", () => ({ googleProvider: () => state.providers.google }));
vi.mock("@/lib/calendars/caldav", async (orig) => ({ ...(await orig<object>()), icloudProvider: () => state.providers.icloud }));
vi.mock("@/lib/hyperplanning", () => ({
  listSchool: async (url: string | null) => (url ? [{ id: "hp:1", title: "Maths", kind: "school", start: 5, end: 6 }] : []),
}));

const { seal } = await import("@/lib/calendars/secret");
const { applyMoves, loadBusy, loadCtx } = await import("@/lib/orchestrator");
const { DEFAULT_SETTINGS } = await import("@/lib/planner");

const key = randomBytes(32);
process.env.CALENDAR_SECRET_KEY = key.toString("hex");

function fake(id: ProviderId, busy: Busy[]): CalendarProvider {
  return {
    id,
    listBusy: vi.fn(async () => busy),
    createEvent: vi.fn(async () => `${id}-new`),
    updateEvent: vi.fn(async () => undefined),
    deleteEvent: vi.fn(async () => undefined),
  };
}

const profile = (google: boolean) => ({
  user_id: "u1",
  timezone: "Europe/Zurich",
  google_refresh_token: google ? "rt" : null,
  google_calendar_id: "primary",
  hyperplanning_url: "https://hp.example/ical",
  settings: {},
});

const icloudRow = (is_primary: boolean) => ({
  id: "c1",
  owner: "u1",
  provider: "icloud",
  account_label: "joe@icloud.com",
  secret_enc: seal("abcd-efgh-ijkl-mnop", key),
  calendar_id: "https://p1-caldav.icloud.com/1/calendars/home/",
  read_calendars: [],
  is_primary,
  created_at: "2026-12-21T00:00:00Z",
});

const task = (over: Record<string, unknown> = {}) => ({
  id: "t1",
  owner: "u1",
  title: "Réviser",
  duration_min: 60,
  deadline: null,
  earliest: null,
  priority: 1,
  status: "todo",
  school_ok: false,
  postpone_count: 0,
  scheduled_start: null,
  scheduled_end: null,
  gcal_event_id: "g-evt",
  calendar_provider: null,
  ...over,
});

const move = { kind: "moved" as const, taskId: "t1", title: "Réviser", from: { start: 0, end: 1 }, to: { start: 1000, end: 2000 } };

beforeEach(() => {
  state.providers = {
    google: fake("google", [{ id: "g1", title: "Dentiste", kind: "fixed", start: 1, end: 2 }]),
    icloud: fake("icloud", [{ id: "icloud:a", title: "Anniversaire Léa", kind: "fixed", start: 3, end: 4 }]),
  };
});

describe("orchestrateur et agendas multiples", () => {
  it("Google seul : même lecture qu'avant (Google + cours), déplacement sur place sans nouvelle colonne", async () => {
    state.db = fakeDb({ calendar_accounts: [], tasks: [task()] });
    const ctx = await loadCtx("u1", profile(true) as never);
    expect((await loadBusy(ctx, Date.now())).map((b) => b.id)).toEqual(["g1", "hp:1"]);

    const tasks = [task()] as never[];
    await applyMoves(ctx, [move], { busy: [], tasks });
    expect(state.providers.google.updateEvent).toHaveBeenCalledWith("g-evt", { title: "Réviser", start: 1000, end: 2000, taskId: "t1" });
    expect(state.providers.google.createEvent).not.toHaveBeenCalled();
    expect(state.db.tables.tasks[0]).not.toHaveProperty("calendar_provider", "google");
    expect(state.db.tables.tasks[0].gcal_event_id).toBe("g-evt");
  });

  it("Google + iCloud : lit les deux, et une base sans la table calendar_accounts retombe sur Google seul", async () => {
    state.db = fakeDb({ calendar_accounts: [icloudRow(false)] });
    const ctx = await loadCtx("u1", profile(true) as never);
    expect((await loadBusy(ctx, Date.now())).map((b) => b.id)).toEqual(["g1", "icloud:a", "hp:1"]);

    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = fakeDb();
    state.db = { ...broken, client: { from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: null, error: { message: "relation does not exist" } }) }) }) }) } };
    const ctx2 = await loadCtx("u1", profile(true) as never);
    expect((await loadBusy(ctx2, Date.now())).map((b) => b.id)).toEqual(["g1", "hp:1"]);
    quiet.mockRestore();
  });

  it("iCloud principal : une tâche encore dans Google est recréée dans iCloud et retirée de Google", async () => {
    state.db = fakeDb({ calendar_accounts: [icloudRow(true)], tasks: [task()] });
    const ctx = await loadCtx("u1", profile(true) as never);
    const tasks = [task()] as never[];
    const lines = await applyMoves(ctx, [move], { busy: [], tasks });
    expect(lines[0]).toContain("J'ai déplacé « Réviser »");
    expect(state.providers.google.deleteEvent).toHaveBeenCalledWith("g-evt");
    expect(state.providers.icloud.createEvent).toHaveBeenCalledWith({ title: "Réviser", start: 1000, end: 2000, taskId: "t1" });
    expect(state.db.tables.tasks[0]).toMatchObject({ gcal_event_id: "icloud-new", calendar_provider: "icloud" });
  });

  it("sans aucun agenda : la tâche va dans l'agenda interne", async () => {
    state.db = fakeDb({ calendar_accounts: [], tasks: [task({ gcal_event_id: null })] });
    const ctx = await loadCtx("u1", profile(false) as never);
    await applyMoves(ctx, [move], { busy: [], tasks: [task({ gcal_event_id: null })] as never[] });
    expect(state.db.tables.tasks[0]).toMatchObject({ calendar_provider: "iphone", gcal_event_id: state.db.tables.elio_events[0].id });
  });

  it("compte relié mais illisible : l'erreur se voit, rien ne part dans l'agenda interne", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    state.db = fakeDb({ calendar_accounts: [{ ...icloudRow(true), secret_enc: "abîmé" }], tasks: [task({ gcal_event_id: null })] });
    const ctx = await loadCtx("u1", profile(false) as never);
    await expect(applyMoves(ctx, [move], { busy: [], tasks: [task({ gcal_event_id: null })] as never[] })).rejects.toThrow(
      "Connecte d'abord le Calendrier de ton iPhone",
    );
    expect(state.db.tables.elio_events ?? []).toHaveLength(0);
    quiet.mockRestore();
  });

  it("iCloud déjà relié marche encore quand ICLOUD_ENABLED est éteint", async () => {
    delete process.env.ICLOUD_ENABLED;
    state.db = fakeDb({ calendar_accounts: [icloudRow(true)] });
    const ctx = await loadCtx("u1", profile(false) as never);
    expect((await loadBusy(ctx, Date.now())).map((b) => b.id)).toContain("icloud:a");
  });
});
