import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type FakeDb } from "./helpers/fakeDb";
import type { CalendarProvider } from "@/lib/calendars/types";
import type { TaskRow } from "@/lib/db";

const state = vi.hoisted(() => ({ db: null as unknown as FakeDb, google: null as unknown as CalendarProvider }));
vi.mock("@/lib/db", () => ({
  db: () => state.db.client,
  unwrap: <T,>(res: { data: T; error: { message: string } | null }) => {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  },
}));
vi.mock("@/lib/calendars/google", () => ({ googleProvider: () => state.google }));
vi.mock("@/lib/hyperplanning", () => ({ listSchool: async () => [] }));

const { deleteUnplaced, placeTask, toPlaceLine, unplaced } = await import("@/lib/toPlace");
const { loadCtx, runActions } = await import("@/lib/orchestrator");
const { HttpError } = await import("@/lib/api");

const NOW = Date.parse("2026-12-22T08:00:00Z");

const task = (over: Partial<TaskRow> & { owner?: string } = {}) => ({
  id: "00000000-0000-4000-8000-000000000001",
  owner: "u1",
  title: "Réviser",
  duration_min: 60,
  deadline: null,
  earliest: null,
  priority: 1,
  status: "todo" as const,
  school_ok: false,
  postpone_count: 0,
  scheduled_start: null,
  scheduled_end: null,
  gcal_event_id: null,
  calendar_provider: null,
  ...over,
});

const profile = (google: boolean) => ({
  user_id: "u1",
  timezone: "Europe/Zurich",
  google_refresh_token: google ? "rt" : null,
  google_calendar_id: "primary",
  hyperplanning_url: null,
  settings: {},
});

beforeEach(() => {
  state.google = {
    id: "google",
    listBusy: vi.fn(async () => []),
    createEvent: vi.fn(async () => "g-new"),
    updateEvent: vi.fn(async () => undefined),
    deleteEvent: vi.fn(async () => undefined),
  };
});

describe("sélection des tâches à placer", () => {
  it("garde les tâches à faire sans créneau, échéance la plus proche d'abord", () => {
    const rows = [
      task({ id: "a", title: "Sans échéance" }),
      task({ id: "b", title: "Placée", scheduled_start: "2026-12-22T10:00:00Z" }),
      task({ id: "c", title: "Faite", status: "done" }),
      task({ id: "d", title: "Vendredi", deadline: "2026-12-25" }),
      task({ id: "e", title: "Demain", deadline: "2026-12-23", duration_min: 30 }),
      task({ id: "f", title: "Événement sans créneau", gcal_event_id: "g-1" }),
    ];
    expect(unplaced(rows)).toEqual([
      { id: "e", title: "Demain", durationMin: 30, deadline: "2026-12-23" },
      { id: "d", title: "Vendredi", durationMin: 60, deadline: "2026-12-25" },
      { id: "a", title: "Sans échéance", durationMin: 60, deadline: null },
    ]);
  });

  it("phrase du brief du matin", () => {
    expect(toPlaceLine(0)).toBeNull();
    expect(toPlaceLine(1)).toBe("1 tâche à placer : ouvre l'app pour lui trouver un créneau.");
    expect(toPlaceLine(3)).toBe("3 tâches à placer : ouvre l'app pour leur trouver un créneau.");
  });
});

describe("Trouve-moi un créneau", () => {
  it("place la tâche dans l'agenda principal et enregistre le créneau", async () => {
    state.db = fakeDb({ calendar_accounts: [], tasks: [task()] });
    const ctx = await loadCtx("u1", profile(true) as never);
    const res = await placeTask(ctx, task().id, NOW);
    expect(res?.placed).toBe(true);
    expect(res?.message).toContain("« Réviser » :");
    expect(state.google.createEvent).toHaveBeenCalledOnce();
    expect(state.db.tables.tasks[0]).toMatchObject({ gcal_event_id: "g-new" });
    expect(state.db.tables.tasks[0].scheduled_start).toEqual(expect.any(String));
  });

  it("sans créneau possible : la tâche reste à placer", async () => {
    state.db = fakeDb({ calendar_accounts: [], tasks: [task({ deadline: "2026-12-01" })] });
    const ctx = await loadCtx("u1", profile(true) as never);
    const res = await placeTask(ctx, task().id, NOW);
    expect(res).toEqual({ placed: false, message: "Toujours pas de créneau libre pour « Réviser » avant sa date limite. Elle reste dans À placer." });
    expect(state.google.createEvent).not.toHaveBeenCalled();
    expect(state.db.tables.tasks[0].scheduled_start).toBeNull();
  });

  it("sans agenda relié : erreur 409 claire", async () => {
    state.db = fakeDb({ calendar_accounts: [], tasks: [task()] });
    const ctx = await loadCtx("u1", profile(false) as never);
    const err = await placeTask(ctx, task().id, NOW).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect((err as InstanceType<typeof HttpError>).status).toBe(409);
  });

  it("ignore la tâche d'un autre compte ou déjà placée", async () => {
    state.db = fakeDb({
      calendar_accounts: [],
      tasks: [task({ owner: "u2" }), task({ id: "00000000-0000-4000-8000-000000000002", scheduled_start: "2026-12-22T10:00:00Z" })],
    });
    const ctx = await loadCtx("u1", profile(true) as never);
    expect(await placeTask(ctx, task().id, NOW)).toBeNull();
    expect(await placeTask(ctx, "00000000-0000-4000-8000-000000000002", NOW)).toBeNull();
    expect(state.google.createEvent).not.toHaveBeenCalled();
  });
});

describe("suppression", () => {
  it("supprime seulement une tâche à placer de l'utilisateur", async () => {
    state.db = fakeDb({ tasks: [task(), task({ id: "x", owner: "u2" }), task({ id: "y", scheduled_start: "2026-12-22T10:00:00Z" })] });
    const ctx = await loadCtx("u1", profile(true) as never);
    expect(await deleteUnplaced(ctx, "x")).toBe(false);
    expect(await deleteUnplaced(ctx, "y")).toBe(false);
    expect(await deleteUnplaced(ctx, task().id)).toBe(true);
    expect(state.db.tables.tasks.map((t) => t.id)).toEqual(["x", "y"]);
  });

  it("ne supprime ni ne replace une tâche qui a encore un événement dans l'agenda", async () => {
    state.db = fakeDb({ calendar_accounts: [], tasks: [task({ gcal_event_id: "g-1" })] });
    const ctx = await loadCtx("u1", profile(true) as never);
    expect(await deleteUnplaced(ctx, task().id)).toBe(false);
    expect(await placeTask(ctx, task().id, NOW)).toBeNull();
    expect(state.db.tables.tasks).toHaveLength(1);
    expect(state.google.createEvent).not.toHaveBeenCalled();
  });
});

describe("réponse d'Elio quand une tâche n'est pas placée", () => {
  const action = (deadline: string | null) =>
    ({ type: "add_task", title: "Dossier", durationMin: 60, deadline, earliest: null, priority: 1, schoolOk: false }) as const;

  it("sans agenda : la tâche est gardée et la réponse parle de À placer", async () => {
    state.db = fakeDb({ calendar_accounts: [], tasks: [] });
    const ctx = await loadCtx("u1", profile(false) as never);
    const lines = await runActions(ctx, [action(null)], { busy: [], tasks: [] }, NOW);
    expect(lines[0]).toMatch(/^« Dossier » : je l'ai mise dans À placer\. Connecte d'abord un agenda/);
    expect(state.db.tables.tasks).toHaveLength(1);
  });

  it("sans créneau : la réponse parle de À placer", async () => {
    state.db = fakeDb({ calendar_accounts: [], tasks: [] });
    const ctx = await loadCtx("u1", profile(true) as never);
    const lines = await runActions(ctx, [action("2026-12-01")], { busy: [], tasks: [] }, NOW);
    expect(lines[0]).toContain("je l'ai mise dans À placer");
    expect(state.db.tables.tasks[0].scheduled_start ?? null).toBeNull();
  });
});
