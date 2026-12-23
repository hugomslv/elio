import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type FakeDb } from "./helpers/fakeDb";
import type { Busy } from "@/lib/planner";

// ELIO-52 : plusieurs liens iCal en lecture seule.
const state = vi.hoisted(() => ({
  db: null as unknown as FakeDb,
  profile: { user_id: "u1", hyperplanning_url: null as string | null, settings: {} },
  feeds: {} as Record<string, Busy[] | Error>,
  check: null as string | null,
}));
vi.mock("@/lib/db", () => ({
  db: () => state.db.client,
  unwrap: <T,>(res: { data: T; error: { message: string } | null }) => {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  },
}));
vi.mock("@/lib/session", () => ({ requireUser: async () => "u1", Unauthorized: class extends Error {} }));
vi.mock("@/lib/orchestrator", () => ({
  loadCtx: async (userId: string) => ({ userId, profile: { ...state.profile }, google: null, settings: {} }),
}));
const hp = vi.hoisted(() => ({
  listSchool: vi.fn(async (url: string | null) => {
    const out = url ? state.feeds[url] : [];
    if (out instanceof Error) throw out;
    return out ?? [];
  }),
  checkIcalUrl: vi.fn(async () => state.check),
}));
vi.mock("@/lib/hyperplanning", () => hp);

const core = await import("@/lib/icalFeeds-core");
const { feedsUnavailable, readFeeds, syncSchoolFeed } = await import("@/lib/icalFeeds");
const route = await import("@/app/api/calendars/ical/route");
type Ctx = import("@/lib/orchestrator").Ctx;

const SCHOOL = "https://ecole.hyperplanning.fr/hp/ical?id=SECRET123";
const GYM = "https://gym.example.ch/agenda.ics?token=abc";
const busy = (id: string, start: number, kind: Busy["kind"] = "school"): Busy => ({ id, title: id, kind, start, end: start + 1 });
const ctxOf = (hyperplanning_url: string | null = null) => ({ userId: "u1", profile: { user_id: "u1", hyperplanning_url, settings: {} }, google: null, settings: {} }) as unknown as Ctx;
const row = (id: string, label: string, url: string, created_at = "2026-12-01") => ({ id, owner: "u1", label, url, created_at });
const req = (method: string, body?: unknown, query = "") =>
  new Request(`http://localhost/api/calendars/ical${query}`, { method, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
const ID = "11111111-2222-3333-4444-555555555555";

beforeEach(() => {
  state.db = fakeDb({ ical_feeds: [], profiles: [{ user_id: "u1", hyperplanning_url: null }] });
  state.profile = { user_id: "u1", hyperplanning_url: null, settings: {} };
  state.feeds = {};
  state.check = null;
  hp.listSchool.mockClear();
  hp.checkIcalUrl.mockClear();
});

describe("logique pure", () => {
  it("masque l'URL : seul l'hôte sort, jamais le jeton", () => {
    expect(core.feedHost(SCHOOL)).toBe("ecole.hyperplanning.fr");
    expect(core.feedHost("pas un lien")).toBe("lien iCal");
    const view = core.feedView({ id: "f1", label: "École", url: SCHOOL });
    expect(view).toEqual({ id: "f1", label: "École", host: "ecole.hyperplanning.fr", school: true });
    expect(JSON.stringify(view)).not.toContain("SECRET123");
  });

  it("garde le lien HyperPlanning du profil comme flux « École » s'il manque à la table", () => {
    const gym = { id: "f2", label: "Gym", url: GYM };
    expect(core.mergeFeeds([gym], SCHOOL)).toEqual([gym, { id: core.LEGACY_SCHOOL_ID, label: "École", url: SCHOOL }]);
    expect(core.mergeFeeds([{ id: "f1", label: "Cours", url: SCHOOL }], SCHOOL)).toHaveLength(1);
    expect(core.mergeFeeds([gym], null)).toEqual([gym]);
  });

  it("chaque événement garde le nom de son flux ; seuls ceux de « École » sont des cours", () => {
    expect(core.tagFeedEvents({ label: "ecole" }, [busy("a", 1)])).toEqual([{ ...busy("a", 1), source: "ecole" }]);
    expect(core.tagFeedEvents({ label: "Gym" }, [busy("b", 1)])[0]).toMatchObject({ kind: "fixed", source: "Gym" });
  });

  it("fusionne les flux, triés, sans doublon d'un même événement", () => {
    const merged = core.mergeFeedEvents([
      core.tagFeedEvents({ label: "École" }, [busy("x", 5), busy("y", 1)]),
      core.tagFeedEvents({ label: "Moodle" }, [busy("x", 5), busy("z", 3)]),
    ]);
    expect(merged.map((b) => `${b.id}:${b.source}`)).toEqual(["y:École", "z:Moodle", "x:École"]);
  });

  it("dit quels flux manquent", () => {
    expect(core.feedsUnavailableLine([])).toBe("");
    expect(core.feedsUnavailableLine(["École"])).toBe("Je n'ai pas pu lire ton agenda « École », je planifie sans pour l'instant.");
    expect(core.feedsUnavailableLine(["École", "Gym", "Moodle", "Gym"])).toBe(
      "Je n'ai pas pu lire tes agendas « École », « Gym » et « Moodle », je planifie sans pour l'instant.",
    );
  });

  it("refuse un 11e lien, un lien déjà là ou un nom déjà pris", () => {
    const feeds = Array.from({ length: 10 }, (_, i) => ({ id: `f${i}`, label: `A${i}`, url: `https://x/${i}` }));
    expect(core.addFeedProblem(feeds, "Gym", GYM)).toMatch(/10 liens iCal/);
    expect(core.addFeedProblem(feeds.slice(0, 2), "Gym", "https://x/1")).toMatch(/déjà ajouté \(« A1 »\)/);
    expect(core.addFeedProblem([{ id: "f", label: "École", url: SCHOOL }], "ECOLE", GYM)).toMatch(/déjà un agenda/);
    expect(core.addFeedProblem([], "Gym", GYM)).toBeNull();
  });

  it("valide le corps : nom, https, webcal:// accepté", () => {
    expect(core.NewFeed.parse({ label: " Gym ", url: " webcal://gym.example.ch/a.ics " })).toEqual({ label: "Gym", url: "https://gym.example.ch/a.ics" });
    expect(core.NewFeed.safeParse({ label: "", url: GYM }).success).toBe(false);
    expect(core.NewFeed.safeParse({ label: "Gym", url: "http://gym.example.ch/a.ics" }).success).toBe(false);
    expect(core.NewFeed.safeParse({ label: "x".repeat(41), url: GYM }).success).toBe(false);
  });
});

describe("readFeeds", () => {
  it("un flux en panne ne bloque pas les autres, et n'est pas relu pendant la requête", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    state.db.tables.ical_feeds = [row("f1", "École", SCHOOL), row("f2", "Gym", GYM, "2026-12-02")];
    state.feeds[SCHOOL] = new Error("timeout");
    state.feeds[GYM] = [busy("g1", 10)];
    const ctx = ctxOf(SCHOOL);
    expect(await readFeeds(ctx, 0, 100)).toEqual([{ ...busy("g1", 10), kind: "fixed", source: "Gym" }]);
    expect(ctx.feedsDown).toEqual([{ id: "f1", label: "École" }]);
    expect(feedsUnavailable(ctx)).toBe("Je n'ai pas pu lire ton agenda « École », je planifie sans pour l'instant.");
    await readFeeds(ctx, 100, 200);
    expect(hp.listSchool.mock.calls.map(([url]) => url)).toEqual([SCHOOL, GYM, GYM]);
    quiet.mockRestore();
  });

  it("table illisible (migration pas passée) : lit quand même le lien HyperPlanning du profil", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    state.db.client = { from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: null, error: { code: "PGRST205", message: "no table" } }) }) }) }) };
    state.feeds[SCHOOL] = [busy("hp:1", 1)];
    expect((await readFeeds(ctxOf(SCHOOL), 0, 100)).map((b) => b.source)).toEqual(["École"]);
    quiet.mockRestore();
  });
});

describe("syncSchoolFeed (PATCH /api/profile)", () => {
  it("crée, remplace puis retire le flux « École »", async () => {
    await syncSchoolFeed("u1", SCHOOL);
    expect(state.db.tables.ical_feeds).toMatchObject([{ owner: "u1", label: "École", url: SCHOOL }]);
    await syncSchoolFeed("u1", "https://autre.ch/a.ics");
    expect(state.db.tables.ical_feeds).toMatchObject([{ label: "École", url: "https://autre.ch/a.ics" }]);
    state.db.tables.ical_feeds.push(row("f2", "Gym", GYM));
    await syncSchoolFeed("u1", null);
    expect(state.db.tables.ical_feeds).toMatchObject([{ label: "Gym" }]);
  });

  it("base pas encore migrée : ne fait rien", async () => {
    state.db.client = { from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: null, error: { code: "42P01", message: "no table" } }) }) }) }) };
    await expect(syncSchoolFeed("u1", SCHOOL)).resolves.toBeUndefined();
  });
});

describe("/api/calendars/ical", () => {
  it("GET ne renvoie que le nom et l'hôte de chaque lien", async () => {
    state.db.tables.ical_feeds = [row(ID, "Gym", GYM)];
    state.profile.hyperplanning_url = SCHOOL;
    const res = await route.GET(req("GET"));
    const body = await res.json();
    expect(body).toEqual({
      max: 10,
      feeds: [
        { id: ID, label: "Gym", host: "gym.example.ch", school: false },
        { id: "school", label: "École", host: "ecole.hyperplanning.fr", school: true },
      ],
    });
    expect(JSON.stringify(body)).not.toMatch(/token|SECRET/);
  });

  it("POST lit le lien avant de l'ajouter, et refuse un lien qui n'est pas un agenda", async () => {
    state.check = "Ce lien ne renvoie pas un agenda iCal.";
    let res = await route.POST(req("POST", { label: "Gym", url: GYM }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Ce lien ne renvoie pas un agenda iCal." });
    expect(hp.checkIcalUrl).toHaveBeenCalledWith(GYM, "ical");
    expect(state.db.tables.ical_feeds).toEqual([]);

    state.check = null;
    res = await route.POST(req("POST", { label: "Gym", url: GYM }));
    expect(res.status).toBe(200);
    expect((await res.json()).feeds).toMatchObject([{ label: "Gym", host: "gym.example.ch" }]);
    expect(state.db.tables.ical_feeds).toMatchObject([{ owner: "u1", label: "Gym", url: GYM }]);

    res = await route.POST(req("POST", { label: "Sport", url: GYM }));
    expect(res.status).toBe(400);
  });

  it("POST refuse au-delà de 10 liens", async () => {
    state.db.tables.ical_feeds = Array.from({ length: 10 }, (_, i) => row(`f${i}`, `A${i}`, `https://x.ch/${i}`));
    const res = await route.POST(req("POST", { label: "Gym", url: GYM }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/10 liens iCal/);
  });

  it("POST d'un premier « École » le donne aussi comme lien HyperPlanning", async () => {
    await route.POST(req("POST", { label: "École", url: SCHOOL }));
    expect(state.db.tables.profiles[0].hyperplanning_url).toBe(SCHOOL);
  });

  it("DELETE retire le lien, et le lien HyperPlanning s'il s'agit du même", async () => {
    state.db.tables.ical_feeds = [row(ID, "École", SCHOOL)];
    state.db.tables.profiles[0].hyperplanning_url = SCHOOL;
    state.profile.hyperplanning_url = SCHOOL;
    const res = await route.DELETE(req("DELETE", undefined, `?id=${ID}`));
    expect(await res.json()).toEqual({ feeds: [], max: 10 });
    expect(state.db.tables.ical_feeds).toEqual([]);
    expect(state.db.tables.profiles[0].hyperplanning_url).toBeNull();
  });

  it("DELETE d'un lien inconnu ou d'un autre compte : 404", async () => {
    state.db.tables.ical_feeds = [{ ...row(ID, "Gym", GYM), owner: "u2" }];
    expect((await route.DELETE(req("DELETE", undefined, `?id=${ID}`))).status).toBe(404);
    expect(state.db.tables.ical_feeds).toHaveLength(1);
    expect((await route.DELETE(req("DELETE", undefined, "?id=pas-un-id"))).status).toBe(404);
    expect((await route.DELETE(req("DELETE"))).status).toBe(400);
  });
});
