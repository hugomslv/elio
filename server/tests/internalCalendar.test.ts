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

vi.mock("@/lib/push", () => ({ notify: vi.fn(async () => 1) }));

const { loadBusy, loadCtx, runActions, schedule } = await import("@/lib/orchestrator");
const { cancelItem, moveItem } = await import("@/lib/itemActions");
const { buildTargets } = await import("@/lib/conversation");
const { placeTask } = await import("@/lib/toPlace");
const { iphoneProvider } = await import("@/lib/calendars/iphone");
const { calendarsView } = await import("@/lib/calendars/store");
const { pruneEvents } = await import("@/lib/calendars/iphone");
const { syncDevice } = await import("@/lib/deviceSync");
const { eveningRollover, todayPlan } = await import("@/lib/routines");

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

/** La table des comptes ne répond pas ; le reste de la base marche. */
function breakAccounts() {
  const client = state.db.client as { from: (t: string) => unknown };
  const real = client.from;
  const down = { select: () => ({ eq: () => ({ order: async () => ({ data: null, error: { message: "timeout" } }) }) }) };
  client.from = (t) => (t === "calendar_accounts" ? down : real(t));
}

describe("agenda relié mais inaccessible : jamais d'agenda interne en silence", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    Object.assign(T(), { elio_events: [], tasks: [] });
  });

  const lostGoogle = () =>
    loadCtx("u1", { user_id: "u1", timezone: "Europe/Zurich", google_refresh_token: "gtok:v1.a.b.c", google_calendar_id: "primary", hyperplanning_url: null, settings: {} } as never);

  it("Google à reconnecter : erreur claire, la tâche reste dans À placer", async () => {
    const lines = await runActions(await lostGoogle(), [rdv, todo], { busy: [], tasks: [] }, NOW);
    expect(lines[0]).toContain("Je n'ai pas pu faire");
    for (const l of lines) expect(l).toContain("Reconnecte Google");
    expect(lines[1]).toContain("À placer");
    expect(T().elio_events).toHaveLength(0);
    T().tasks[0].status = "todo";
    await expect(placeTask(await lostGoogle(), String(T().tasks[0].id), NOW)).rejects.toThrow("Reconnecte Google");
  });

  it("Google à reconnecter, mais iPhone relié : l'iPhone reçoit", async () => {
    await linkIphone();
    await runActions(await lostGoogle(), [rdv], { busy: [], tasks: [] }, NOW);
    expect(T().elio_events).toHaveLength(1);
  });

  it("comptes illisibles (base en panne) : erreur claire, et l'app ne propose pas de relier", async () => {
    breakAccounts();
    const lines = await runActions(await ctxOf(), [rdv], { busy: [], tasks: [] }, NOW);
    expect(lines[0]).toContain("Je n'arrive pas à lire tes agendas");
    expect(T().elio_events).toHaveLength(0);
    expect((await todayPlan(await ctxOf(), NOW)).calendarConnected).toBe(true);
    // Le téléphone ne doit rien retirer.
    expect((await sync()).events).toBeNull();
  });

  it("comptes illisibles : le bilan du soir échoue pour être retenté, au lieu de dire « connecte un agenda »", async () => {
    T().tasks = [{ id: "t1", owner: "u1", title: "Réviser", status: "todo", duration_min: 60, scheduled_start: new Date(NOW).toISOString() }];
    breakAccounts();
    await expect(eveningRollover(await ctxOf(), NOW)).rejects.toThrow("Je n'arrive pas à lire tes agendas");
  });

  it("comptes illisibles mais Google marche : Elio continue avec Google", async () => {
    state.connected = true;
    breakAccounts();
    await runActions(await ctxOf(), [rdv], { busy: [], tasks: [] }, NOW);
    expect(state.google).toHaveLength(1);
  });
});

describe("passage d'une tâche à Google", () => {
  it("l'agenda noté suit, en base et dans l'état courant", async () => {
    const t = T().tasks[0];
    expect(t.calendar_provider).toBe("iphone");
    Object.assign(t, { scheduled_start: null, scheduled_end: null, gcal_event_id: null });
    state.connected = true;
    const row = { ...t };
    await schedule(await ctxOf(), row as never, { start: NOW + 1e8, end: NOW + 1e8 + 36e5 }, { busy: [], tasks: [] });
    expect(t).toMatchObject({ gcal_event_id: "g-1", calendar_provider: null });
    expect(row).toMatchObject({ gcal_event_id: "g-1", calendar_provider: null });
  });

  it("placée puis bousculée dans le même message : un seul événement", async () => {
    Object.assign(T(), { elio_events: [], tasks: [] });
    const s = { busy: [], tasks: [] };
    const ctx = await ctxOf();
    await runActions(ctx, [todo], s, NOW);
    const start = new Date(String(T().elio_events[0].starts_at));
    const time = start.toLocaleTimeString("fr-CH", { timeZone: "Europe/Zurich", hour: "2-digit", minute: "2-digit" });
    const date = start.toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });
    await runActions(ctx, [{ ...(rdv as object), date, start: time, end: null, durationMin: 60 } as never], s, NOW);
    expect(T().elio_events.map((e) => e.title).sort()).toEqual(["Dentiste", "Réviser"]);
  });
});

describe("plus de 1000 tâches placées", () => {
  it("un événement récent n'est ni caché ni oublié à la liaison", async () => {
    const at = (i: number) => new Date(NOW - (2000 - i) * 36e5).toISOString();
    const many = Array.from({ length: 1200 }, (_, i) => ({ id: `t${i}`, owner: "u1", title: `T${i}`, status: "done", gcal_event_id: `e${i}`, calendar_provider: "iphone" }));
    T().tasks = [...many, { id: "last", owner: "u1", title: "Dernière", status: "todo", gcal_event_id: "elast", calendar_provider: "iphone" }];
    T().elio_events = [
      ...many.map((t, i) => ({ id: t.gcal_event_id, owner: "u1", task_id: t.id, title: t.title, starts_at: at(i), ends_at: at(i + 1) })),
      { id: "elast", owner: "u1", task_id: "last", title: "Dernière", starts_at: new Date(NOW + 36e5).toISOString(), ends_at: new Date(NOW + 72e5).toISOString() },
    ];
    expect((await iphoneProvider("u1").listBusy(NOW, NOW + 1e8)).map((b) => b.title)).toEqual(["Dernière"]);
    await pruneEvents("u1");
    expect(T().elio_events).toHaveLength(1201);
  });
});
