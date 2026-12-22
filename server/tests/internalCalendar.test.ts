import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type FakeDb } from "./helpers/fakeDb";
import type { Busy } from "@/lib/planner";

// Agenda interne : ce qu'Elio note sans agenda relié survit à la liaison de l'iPhone puis de Google.
const state = vi.hoisted(() => ({ db: null as unknown as FakeDb, google: [] as Busy[], connected: false }));
vi.mock("@/lib/db", async (orig) => ({
  ...(await orig<object>()),
  db: () => state.db.client,
  unwrap: <T,>(res: { data: T; error: { message: string } | null }) => {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  },
}));
vi.mock("@/lib/calendars/google", () => ({
  googleProvider: () => ({
    id: "google",
    listBusy: async () => state.google.map((b) => ({ ...b })),
    createEvent: async (e: { title: string; start: number; end: number; taskId?: string }) => {
      const id = `g-${state.google.length + 1}`;
      state.google.push({ id: e.taskId ?? id, title: e.title, kind: e.taskId ? "flexible" : "fixed", start: e.start, end: e.end });
      return id;
    },
    updateEvent: async () => undefined,
    deleteEvent: async () => undefined,
  }),
}));
vi.mock("@/lib/hyperplanning", () => ({ listSchool: async () => [] }));
vi.mock("@/lib/session", () => ({ requireUser: async () => "u1", Unauthorized: class extends Error {} }));

const { loadBusy, loadCtx, runActions } = await import("@/lib/orchestrator");
const { cancelItem, moveItem } = await import("@/lib/itemActions");
const { buildTargets } = await import("@/lib/conversation");
const { calendarsView } = await import("@/lib/calendars/store");
const { pruneEvents } = await import("@/lib/calendars/iphone");
const { syncDevice } = await import("@/lib/deviceSync");
const { todayPlan } = await import("@/lib/routines");

const NOW = Date.parse("2026-12-21T08:00:00Z");
const ctxOf = () =>
  loadCtx("u1", {
    user_id: "u1",
    timezone: "Europe/Zurich",
    google_refresh_token: state.connected ? "rt" : null,
    google_calendar_id: "primary",
    hyperplanning_url: null,
    settings: {},
  } as never);
const rdv = { type: "add_event", title: "Dentiste", date: "2026-12-22", start: "10:00", end: "11:00", durationMin: null, people: [] } as never;
const todo = { type: "add_task", title: "Réviser", durationMin: 60, deadline: null, earliest: null, priority: 1, schoolOk: false } as never;
const seen = async () => (await loadBusy(await ctxOf(), NOW)).map((b) => b.title).sort();
const T = () => state.db.tables;
const linkIphone = async () => {
  await pruneEvents("u1");
  T().calendar_accounts.push({ id: "c1", owner: "u1", provider: "iphone", account_label: null, secret_enc: null, is_primary: false });
};
const sync = async () => syncDevice(await ctxOf(), { from: NOW - 1e9, to: NOW + 1e10, calendar: { events: [], edits: [], deleted: [] } }, NOW);

/** Sans agenda relié : un rendez-vous et une tâche. */
beforeEach(async () => {
  state.db = fakeDb({ calendar_accounts: [], tasks: [], elio_events: [], people: [] });
  state.google = [];
  state.connected = false;
  await runActions(await ctxOf(), [rdv, todo], { busy: [], tasks: [] }, NOW);
});

describe("agenda interne", () => {
  it("garde le rendez-vous et la tâche, et l'app propose toujours de relier un agenda", async () => {
    expect(await seen()).toEqual(["Dentiste", "Réviser"]);
    const ctx = await ctxOf();
    expect((await todayPlan(ctx, NOW)).calendarConnected).toBe(false);
    expect(calendarsView(false, false, []).primary).toBeNull();
  });

  it("déplace et annule sans agenda relié", async () => {
    const ctx = await ctxOf();
    const busy = await loadBusy(ctx, NOW);
    const targets = buildTargets([], busy, NOW, NOW + 7 * 86_400_000);
    const ref = [...targets.entries()].find(([, t]) => t.kind === "event")![0];
    const s = { busy, tasks: [], targets };
    expect(await moveItem(ctx, { type: "move", targets: [ref], date: null, start: "15:00" } as never, s, NOW)).toContain("J'ai déplacé « Dentiste »");
    expect(T().elio_events.find((e) => e.title === "Dentiste")!.starts_at).toBe("2026-12-22T14:00:00.000Z");
    expect(await cancelItem(ctx, { type: "cancel", targets: [ref] } as never, s)).toContain("J'ai annulé « Dentiste »");
    expect(await seen()).toEqual(["Réviser"]);
  });

  it("iPhone relié ensuite : tout part sur le téléphone, une seule fois", async () => {
    await linkIphone();
    expect((await sync()).events!.map((e) => e.title).sort()).toEqual(["Dentiste", "Réviser"]);
    expect((await sync()).events).toHaveLength(2);
    expect(await seen()).toEqual(["Dentiste", "Réviser"]);
  });

  it("puis Google : rien de perdu ni doublé ; une tâche déplacée passe dans Google", async () => {
    await linkIphone();
    await sync();
    state.connected = true;
    expect(await seen()).toEqual(["Dentiste", "Réviser"]);
    const ctx = await ctxOf();
    const busy = await loadBusy(ctx, NOW);
    const tasks = [...T().tasks] as never[];
    const targets = buildTargets(tasks, busy, NOW, NOW + 7 * 86_400_000);
    const ref = [...targets.entries()].find(([, t]) => t.kind === "task")![0];
    await moveItem(ctx, { type: "move", targets: [ref], date: "2026-12-23", start: "15:00" } as never, { busy, tasks, targets }, NOW);
    expect(await seen()).toEqual(["Dentiste", "Réviser"]);
    expect(T().elio_events.map((e) => e.title)).toEqual(["Dentiste"]);
    expect(state.google).toHaveLength(1);
    // Le téléphone retire la copie de la tâche.
    expect((await sync()).events!.map((e) => e.title)).toEqual(["Dentiste"]);
  });

  it("Google seul, sans l'iPhone : le rendez-vous d'avant reste lu et déplaçable", async () => {
    state.connected = true;
    expect(await seen()).toEqual(["Dentiste", "Réviser"]);
    const ctx = await ctxOf();
    const busy = await loadBusy(ctx, NOW);
    const targets = buildTargets([], busy, NOW, NOW + 7 * 86_400_000);
    const ref = [...targets.entries()].find(([, t]) => t.kind === "event")![0];
    await moveItem(ctx, { type: "move", targets: [ref], date: null, start: "15:00" } as never, { busy, tasks: [], targets }, NOW);
    expect(T().elio_events.find((e) => e.title === "Dentiste")!.starts_at).toBe("2026-12-22T14:00:00.000Z");
    expect(state.google).toHaveLength(0);
  });

  it("vieille copie dans Google (délié puis relié) : le créneau d'Elio l'emporte", async () => {
    const id = String(T().tasks[0].id);
    state.google = [{ id, title: "Réviser", kind: "flexible", start: NOW, end: NOW + 1 }];
    state.connected = true;
    const found = (await loadBusy(await ctxOf(), NOW)).filter((b) => b.id === id);
    expect(found).toHaveLength(1);
    expect(new Date(found[0].start).toISOString()).toBe(T().tasks[0].scheduled_start);
  });
});
