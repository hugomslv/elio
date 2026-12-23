import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type FakeDb } from "./helpers/fakeDb";
import type { Busy } from "@/lib/planner";
import type { CalendarProvider } from "@/lib/calendars/types";

// ELIO-38 : une panne de HyperPlanning ne bloque plus Elio (I1), et l'agenda est lu jusqu'à la fenêtre
// de recherche de la tâche (I4).
const state = vi.hoisted(() => ({
  db: null as unknown as FakeDb,
  google: null as unknown as CalendarProvider,
  school: (async () => []) as (url: string | null, from: number, to: number) => Promise<Busy[]>,
  reply: "C'est noté.",
  actions: [] as unknown[],
}));
vi.mock("@/lib/db", () => ({
  db: () => state.db.client,
  unwrap: <T,>(res: { data: T; error: { message: string } | null }) => {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  },
}));
vi.mock("@/lib/calendars/google", () => ({ googleProvider: () => state.google }));
vi.mock("@/lib/hyperplanning", () => ({ listSchool: (url: string | null, from: number, to: number) => state.school(url, from, to) }));
vi.mock("@/lib/interpret", () => ({
  interpret: async () => ({ reply: state.reply, actions: state.actions }),
  answerFromNotes: async () => "",
}));
vi.mock("@/lib/pendingMoves", () => ({ answerPendingMoves: async () => null, proposeMoves: async () => [] }));
const push = vi.hoisted(() => ({ notify: vi.fn(), checkReceipts: vi.fn() }));
vi.mock("@/lib/push", () => push);
vi.mock("@/lib/mail", () => ({ morningMail: async () => [] }));

const { handleMessage, loadBusy, loadCtx, runActions } = await import("@/lib/orchestrator");
/** Le lien HyperPlanning du profil est le flux « École » (ELIO-52). */
const SCHOOL_UNAVAILABLE = "Je n'ai pas pu lire ton agenda « École », je planifie sans pour l'instant.";
type State = import("@/lib/orchestrator").State;
const { eveningRollover, morningBrief, todayPlan } = await import("@/lib/routines");
const { addDays, localToMs, msToLocal } = await import("@/lib/time");

const at = (date: string, time: string) => localToMs(date, time);
const local = (ms: number) => `${msToLocal(ms).date} ${msToLocal(ms).time}`;
const today = "2027-01-04";
const now = at(today, "08:00");

const profile = {
  user_id: "u1",
  timezone: "Europe/Zurich",
  google_refresh_token: "rt",
  google_calendar_id: "primary",
  hyperplanning_url: "https://hp.example/ical",
  settings: {},
};

/** Google : journées pleines (06:00-23:00) jusqu'au `fullUntil` exclu, et seulement dans la plage demandée. */
function googleFullUntil(fullUntil: string): CalendarProvider {
  return {
    id: "google",
    listBusy: vi.fn(async (from: number, to: number) => {
      const out: Busy[] = [];
      for (let d = today; d < fullUntil; d = addDays(d, 1)) {
        const b: Busy = { id: `full:${d}`, title: "Stage", kind: "fixed", start: at(d, "06:00"), end: at(d, "23:00") };
        if (b.end > from && b.start < to) out.push(b);
      }
      return out;
    }),
    createEvent: vi.fn(async () => "g-new"),
    updateEvent: vi.fn(async () => undefined),
    deleteEvent: vi.fn(async () => undefined),
  };
}

/** HyperPlanning : un cours le matin du jour donné, rendu seulement s'il tombe dans la plage demandée. */
const courseOn = (date: string) => async (_url: string | null, from: number, to: number) => {
  const c: Busy = { id: `hp:${date}`, title: "Maths", kind: "school", start: at(date, "07:00"), end: at(date, "12:00") };
  return c.end > from && c.start < to ? [c] : [];
};

const addTask = (over: Record<string, unknown>) => ({
  type: "add_task" as const,
  title: "Dossier",
  durationMin: 60,
  deadline: null,
  earliest: null,
  priority: 1,
  schoolOk: false,
  ...over,
});

beforeEach(() => {
  state.db = fakeDb({ calendar_accounts: [], tasks: [], messages: [] });
  state.google = googleFullUntil(today);
  state.school = async () => [];
  state.reply = "C'est noté.";
  state.actions = [];
  push.notify.mockClear();
});

describe("panne de HyperPlanning (I1)", () => {
  it("loadBusy continue sans les cours et le note", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    state.google = googleFullUntil(addDays(today, 1));
    state.school = async () => {
      throw new Error("The operation was aborted due to timeout");
    };
    const ctx = await loadCtx("u1", profile as never);
    expect((await loadBusy(ctx, now)).map((b) => b.id)).toEqual([`full:${today}`]);
    expect(ctx.feedsDown).toEqual([{ id: "school", label: "École" }]);
    quiet.mockRestore();
  });

  it("l'agenda principal en panne bloque toujours (sinon Elio écraserait des rendez-vous)", async () => {
    state.google.listBusy = vi.fn(async () => {
      throw new Error("Google 503");
    });
    const ctx = await loadCtx("u1", profile as never);
    await expect(loadBusy(ctx, now)).rejects.toThrow("Google 503");
  });

  it("la discussion répond quand même et dit qu'elle planifie sans les cours", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    state.school = async () => {
      throw new Error("HyperPlanning n'a pas renvoyé un agenda iCal");
    };
    state.actions = [addTask({})];
    const ctx = await loadCtx("u1", profile as never);
    const reply = await handleMessage(ctx, "je dois faire mon dossier", now);
    expect(reply).toContain("C'est noté.");
    expect(reply).toContain("« Dossier » :");
    expect(reply).toContain(SCHOOL_UNAVAILABLE);
    quiet.mockRestore();
  });

  it("l'écran Aujourd'hui, le brief du matin et le bilan du soir passent et le disent", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    state.school = async () => {
      throw new Error("fetch failed");
    };
    expect(await todayPlan(await loadCtx("u1", profile as never), now, today)).toMatchObject({ schoolUnavailable: true, events: [] });

    const brief = await morningBrief(await loadCtx("u1", profile as never), now, today);
    expect(brief).toBe(`Rien de prévu aujourd'hui.\n${SCHOOL_UNAVAILABLE}`);
    expect(push.notify).toHaveBeenLastCalledWith("u1", "Bonjour, voici ta journée", brief, "/");

    state.db.tables.tasks = [
      {
        id: "t1",
        owner: "u1",
        title: "Dossier",
        duration_min: 60,
        deadline: null,
        earliest: null,
        priority: 1,
        status: "todo",
        school_ok: false,
        postpone_count: 0,
        scheduled_start: new Date(at(today, "09:00")).toISOString(),
        scheduled_end: null,
        gcal_event_id: "g1",
        calendar_provider: null,
      },
    ];
    const evening = await eveningRollover(await loadCtx("u1", profile as never), at(today, "21:00"), today);
    expect(evening).toContain("Dossier");
    expect(evening).toContain(SCHOOL_UNAVAILABLE);
    // ELIO-59 : la tâche reportée garde son jour d'origine, la to-do du lendemain le montre.
    expect(state.db.tables.tasks[0]).toMatchObject({ postpone_count: 1, earliest: today });
    const next = await todayPlan(await loadCtx("u1", profile as never), at(addDays(today, 1), "08:00"), addDays(today, 1));
    const moved = next.tasks.find((t) => t.id === "t1");
    expect(moved).toMatchObject({ movedByElio: true, from: today });
    quiet.mockRestore();
  });

  it("sans panne, rien n'est ajouté", async () => {
    const ctx = await loadCtx("u1", profile as never);
    expect(await handleMessage(ctx, "salut", now)).toBe("C'est noté.");
  });
});

describe("horizon d'agenda (I4)", () => {
  it("échéance dans 6 semaines : l'agenda est lu jusqu'à la date limite, la tâche ne tombe pas sur un cours non lu", async () => {
    // Pleines jusqu'au 8 février ; ce jour-là, cours le matin. Avant : lecture sur 21 jours, la tâche tombait
    // le 25 janvier en plein stage. Après : lu jusqu'au 15 février, premier créneau après le cours.
    state.google = googleFullUntil("2027-02-08");
    state.school = courseOn("2027-02-08");
    const ctx = await loadCtx("u1", profile as never);
    const run: State = { busy: await loadBusy(ctx, now), tasks: [] };
    const lines = await runActions(ctx, [addTask({ deadline: "2027-02-15" })], run, now);
    expect(lines[0]).toContain("« Dossier » :");
    const task = state.db.tables.tasks[0];
    expect(local(Date.parse(task.scheduled_start as string))).toBe("2027-02-08 13:00");
    // La lecture complémentaire part de la fin de la première et couvre la date limite.
    const last = (state.google.listBusy as ReturnType<typeof vi.fn>).mock.calls.at(-1)!;
    expect(last[1]).toBeGreaterThan(at("2027-02-15", "23:00"));
    expect(run.busyUntil).toBe(last[1]);
  });

  it("« pas avant dans 4 semaines » sans date limite : la recherche part de cette date", async () => {
    state.school = courseOn("2027-02-01");
    const ctx = await loadCtx("u1", profile as never);
    const run: State = { busy: await loadBusy(ctx, now), tasks: [] };
    const lines = await runActions(ctx, [addTask({ earliest: "2027-02-01" })], run, now);
    expect(lines[0]).toContain("« Dossier » :");
    expect(local(Date.parse(state.db.tables.tasks[0].scheduled_start as string))).toBe("2027-02-01 13:00");
  });

  it("HyperPlanning déjà en panne : la lecture complémentaire n'attend pas un second délai", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const school = vi.fn(async () => {
      throw new Error("The operation was aborted due to timeout");
    });
    state.school = school;
    const ctx = await loadCtx("u1", profile as never);
    const run: State = { busy: await loadBusy(ctx, now), tasks: [] };
    await runActions(ctx, [addTask({ deadline: "2027-02-15" })], run, now);
    expect(state.google.listBusy).toHaveBeenCalledTimes(2);
    expect(school).toHaveBeenCalledTimes(1);
    quiet.mockRestore();
  });

  it("l'agenda principal en panne pendant la lecture complémentaire : la tâche n'est pas placée", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const ctx = await loadCtx("u1", profile as never);
    const run: State = { busy: await loadBusy(ctx, now), tasks: [] };
    state.google.listBusy = vi.fn(async () => {
      throw new Error("Google 503");
    });
    const lines = await runActions(ctx, [addTask({ deadline: "2027-02-15" })], run, now);
    expect(lines[0]).toContain("Google 503");
    expect(state.db.tables.tasks[0]?.scheduled_start ?? null).toBeNull();
    quiet.mockRestore();
  });

  it("une tâche proche ne relit pas l'agenda", async () => {
    const ctx = await loadCtx("u1", profile as never);
    const run: State = { busy: await loadBusy(ctx, now), tasks: [] };
    await runActions(ctx, [addTask({ deadline: "2027-01-06" })], run, now);
    expect(state.google.listBusy).toHaveBeenCalledTimes(1);
  });
});
