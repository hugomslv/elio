import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type FakeDb } from "./helpers/fakeDb";
import type { CalendarBusy } from "@/lib/calendars/types";

const state = vi.hoisted(() => ({ db: null as unknown as FakeDb }));
vi.mock("@/lib/db", async (orig) => ({ ...(await orig<object>()), db: () => state.db.client, getProfile: async () => state.db.tables.profiles[0] }));
vi.mock("@/lib/session", () => ({ requireUser: async () => "u1", Unauthorized: class extends Error {} }));
vi.mock("@/lib/hyperplanning", () => ({ listSchool: async () => [] }));

const { withoutCopies } = await import("@/lib/calendars/iphone");
const { loadCtx, loadBusy, runActions } = await import("@/lib/orchestrator");
const { importBirthdays, SyncBody, syncDevice } = await import("@/lib/deviceSync");
const { deleteUnplaced, placeTask } = await import("@/lib/toPlace");
const iphone = await import("@/app/api/calendars/iphone/route");
const sync = await import("@/app/api/device/sync/route");

const NOW = Date.parse("2026-12-22T08:00:00Z");
const H = 3_600_000;
const FROM = NOW - 24 * H;
const TO = NOW + 400 * 24 * H;
const photo = [{ id: "ek1", title: "Dentiste", start: NOW + H, end: NOW + 2 * H }];
const cal = (over = {}) => ({ events: photo, edits: [], deleted: [], ...over });
const ctx = () => loadCtx("u1");
const T = () => state.db.tables;
const addFixed = async () =>
  runActions(await ctx(), [{ type: "add_event", title: "Coiffeur", date: "2026-12-23", start: "10:00", end: "11:00", durationMin: null, people: [] } as never], { busy: [], tasks: [] }, NOW);

beforeEach(() => {
  state.db = fakeDb({
    profiles: [{ user_id: "u1", timezone: "Europe/Zurich", google_refresh_token: null, hyperplanning_url: null, settings: {} }],
    calendar_accounts: [{ id: "c1", owner: "u1", provider: "iphone", secret_enc: null, is_primary: false }],
    device_calendars: [],
    elio_events: [],
    tasks: [],
    people: [],
    notes: [],
  });
});

describe("agenda de l'iPhone sans Google", () => {
  it("la photo du téléphone occupe l'agenda, et rien n'a changé la fois suivante", async () => {
    const first = await syncDevice(await ctx(), { from: FROM, to: TO, calendar: cal() }, NOW);
    expect(first).toEqual({ changed: true, events: [], reminders: [] });
    expect(await loadBusy(await ctx(), NOW)).toMatchObject([{ title: "Dentiste", kind: "fixed" }]);
    expect((await syncDevice(await ctx(), { from: FROM, to: TO, calendar: cal() }, NOW)).changed).toBe(false);
  });

  it("un rendez-vous créé par Elio est renvoyé au téléphone, puis suit un déplacement fait dans Calendrier", async () => {
    expect(await addFixed()).toEqual([]);
    const { events } = await syncDevice(await ctx(), { from: FROM, to: TO, calendar: cal() }, NOW);
    expect(events).toMatchObject([{ title: "Coiffeur", start: Date.parse("2026-12-23T09:00:00Z") }]);
    const moved = { ...events![0], start: events![0].start + H, end: events![0].end + H };
    const after = await syncDevice(await ctx(), { from: FROM, to: TO, calendar: cal({ edits: [moved] }) }, NOW);
    expect(after).toMatchObject({ changed: true, events: [moved] });
  });

  it("une tâche placée puis effacée dans Calendrier retourne dans « À placer »", async () => {
    T().tasks.push({ id: "t1", owner: "u1", title: "Réviser", duration_min: 60, priority: 1, status: "todo", scheduled_start: null, gcal_event_id: null, deadline: null, earliest: null, postpone_count: 0 });
    await syncDevice(await ctx(), { from: FROM, to: TO, calendar: cal() }, NOW);
    expect(await placeTask(await ctx(), "t1", NOW)).toMatchObject({ placed: true });
    expect(T().tasks[0]).toMatchObject({ calendar_provider: "iphone" });
    const id = String(T().elio_events[0].id);
    const res = await syncDevice(await ctx(), { from: FROM, to: TO, calendar: cal({ deleted: [id] }) }, NOW);
    expect(res.events).toEqual([]);
    expect(T().tasks[0]).toMatchObject({ status: "todo", scheduled_start: null, gcal_event_id: null, calendar_provider: null });
  });

  it("un autre compte ne peut pas modifier mes événements", async () => {
    await addFixed();
    const id = String(T().elio_events[0].id);
    T().elio_events[0].owner = "u2";
    await syncDevice(await ctx(), { from: FROM, to: TO, calendar: cal({ deleted: [id] }) }, NOW);
    expect(T().elio_events).toHaveLength(1);
  });

  it("agenda relié de nouveau : une tâche partie dans un autre agenda ne revient pas, et reste intacte", async () => {
    T().elio_events.push({ id: "0b0b0b0b-0000-4000-8000-000000000001", owner: "u1", task_id: "t1", title: "Réviser", starts_at: "2026-12-23T09:00:00.000Z", ends_at: "2026-12-23T10:00:00.000Z" });
    T().tasks.push({ id: "t1", owner: "u1", title: "Réviser", status: "todo", gcal_event_id: "g1", calendar_provider: null, scheduled_start: "2026-12-24T09:00:00.000Z" });
    await syncDevice(await ctx(), { from: FROM, to: TO, calendar: cal({ deleted: ["0b0b0b0b-0000-4000-8000-000000000001"] }) }, NOW);
    expect(T().tasks[0]).toMatchObject({ gcal_event_id: "g1", scheduled_start: "2026-12-24T09:00:00.000Z" });
    T().elio_events.push({ id: "e2", owner: "u1", task_id: "t1", title: "Réviser", starts_at: "2026-12-23T09:00:00.000Z", ends_at: "2026-12-23T10:00:00.000Z" });
    await iphone.POST(new Request("http://localhost/api/calendars/iphone", { method: "POST" }));
    expect(T().elio_events).toHaveLength(0);
  });

  it("agenda délié : le téléphone n'a rien à toucher et la photo est effacée", async () => {
    await syncDevice(await ctx(), { from: FROM, to: TO, calendar: cal() }, NOW);
    const res = await iphone.DELETE(new Request("http://localhost/api/calendars/iphone", { method: "DELETE" }));
    expect(await res.json()).toMatchObject({ primary: null, accounts: [] });
    expect(T().device_calendars).toHaveLength(0);
    expect((await syncDevice(await ctx(), { from: FROM, to: TO, calendar: cal() }, NOW)).events).toBeNull();
    expect(T().device_calendars).toHaveLength(0);
  });

  it("relier ne demande aucun secret ; un corps illisible est refusé", async () => {
    T().calendar_accounts = [];
    const res = await iphone.POST(new Request("http://localhost/api/calendars/iphone", { method: "POST" }));
    expect(await res.json()).toMatchObject({ primary: "iphone", accounts: [{ provider: "iphone", primary: true }] });
    const bad = await sync.POST(new Request("http://localhost/api/device/sync", { method: "POST", body: JSON.stringify({ from: 0 }) }));
    expect(bad.status).toBe(400);
    expect(SyncBody.safeParse({ from: 0, to: 1, reminders: [{ id: "r", title: "x", due: "2026-02-31", done: false }] }).success).toBe(false);
  });
});

describe("copies d'un même événement", () => {
  const ev = (over: Partial<CalendarBusy>): CalendarBusy => ({ id: "iphone:a:1", title: "Cours", kind: "fixed", start: 1, end: 2, ...over });
  it("garde une seule fois un événement lu aussi par le serveur, jamais un autre qui a le même titre", () => {
    const busy = [ev({}), ev({ id: "iphone:b:5", title: "Réviser", start: 5, end: 6 }), ev({ id: "iphone:c:9", title: "Dentiste", start: 9, end: 10 })];
    const others = [ev({ id: "hp:1", kind: "school" }), ev({ id: "t1", title: "Réviser", kind: "flexible", start: 7, end: 8 })];
    expect(withoutCopies(busy, others).map((b) => b.title)).toEqual(["Réviser", "Dentiste"]);
  });
});

describe("rappels", () => {
  const reminders = [{ id: "r1", title: "Payer la facture", due: "2026-12-24", done: false, recurring: false }];
  it("copie, coche, puis abandonne sans que le rappel revienne", async () => {
    await syncDevice(await ctx(), { from: FROM, to: TO, reminders }, NOW);
    expect(T().tasks).toMatchObject([{ title: "Payer la facture", deadline: "2026-12-24", duration_min: 30, reminder_id: "r1" }]);
    Object.assign(T().tasks[0], { status: "done", scheduled_start: null });
    expect((await syncDevice(await ctx(), { from: FROM, to: TO, reminders }, NOW)).reminders).toEqual([{ id: "r1", done: true }]);
    Object.assign(T().tasks[0], { status: "todo", gcal_event_id: null });
    expect(await deleteUnplaced(await ctx(), String(T().tasks[0].id))).toBe(true);
    expect((await syncDevice(await ctx(), { from: FROM, to: TO, reminders }, NOW)).changed).toBe(false);
    expect(T().tasks).toHaveLength(1);
    expect(T().tasks[0].status).toBe("dropped");
  });
});

describe("rappel dont la date est passée", () => {
  it("peut encore trouver un créneau", async () => {
    T().tasks.push({ id: "t1", owner: "u1", title: "Payer", duration_min: 30, priority: 1, status: "todo", scheduled_start: null, gcal_event_id: null, deadline: "2020-01-01", earliest: null, postpone_count: 0, reminder_id: "r1" });
    expect(await placeTask(await ctx(), "t1", NOW)).toMatchObject({ placed: true });
  });
});

describe("anniversaires des Contacts", () => {
  it("crée les fiches, complète celles sans date et ne remplace jamais une date connue", async () => {
    T().people.push({ id: "p1", owner: "u1", name: "Léa", birthday: null }, { id: "p2", owner: "u1", name: "Neil", birthday: "2004-05-01" });
    const people = [{ name: "léa", birthday: "03-12" }, { name: "Neil", birthday: "2001-01-01" }, { name: "Maya", birthday: "2005-02-03" }, { name: "Maya", birthday: "2005-02-03" }];
    expect(await importBirthdays(await ctx(), people)).toEqual({ added: 1, completed: 1 });
    expect(T().people.map((p) => [p.name, p.birthday])).toEqual([["Léa", "03-12"], ["Neil", "2004-05-01"], ["Maya", "2005-02-03"]]);
  });

  it("prend aussi un contact sans anniversaire, sans effacer une date connue", async () => {
    T().people.push({ id: "p2", owner: "u1", name: "Neil", birthday: "2004-05-01" });
    expect(await importBirthdays(await ctx(), [{ name: "Neil", birthday: null }, { name: "Inès", birthday: null }])).toEqual({ added: 1, completed: 0 });
    expect(T().people.map((p) => [p.name, p.birthday])).toEqual([["Neil", "2004-05-01"], ["Inès", null]]);
  });
});
