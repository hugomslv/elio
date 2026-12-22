import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type FakeDb } from "./helpers/fakeDb";

// Base simulée partagée par le module mail et le test.
const state = vi.hoisted(() => ({ db: null as unknown as FakeDb }));
vi.mock("@/lib/db", () => ({
  db: () => state.db.client,
  unwrap: <T,>(res: { data: T; error: { message: string } | null }) => {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  },
}));

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64url");
const message = (id: string, labels: string[] = ["INBOX"]) => ({
  id,
  threadId: `t-${id}`,
  labelIds: labels,
  internalDate: String(Date.parse("2026-12-21T07:00:00Z")),
  payload: {
    mimeType: "text/plain",
    headers: [
      { name: "From", value: "Léa <lea@x.ch>" },
      { name: "Subject", value: `Sujet ${id}` },
      { name: "Message-ID", value: `<${id}@x.ch>` },
    ],
    body: { data: b64(`Texte du mail ${id}`) },
  },
});

const gmail = vi.hoisted(() => ({
  GmailError: class extends Error {
    constructor(
      readonly status: number,
      m: string,
    ) {
      super(m);
    }
  },
  gmailProfile: vi.fn(),
  searchIds: vi.fn(),
  historySince: vi.fn(),
  getMessage: vi.fn(),
  sendRaw: vi.fn(),
}));
vi.mock("@/lib/gmail", () => gmail);

const ai = vi.hoisted(() => ({ analyzeMail: vi.fn() }));
vi.mock("@/lib/mailInterpret", () => ai);

const orchestrator = vi.hoisted(() => ({
  loadCtx: vi.fn(async (userId: string, profile: Record<string, unknown>) => ({
    userId,
    profile,
    google: { refreshToken: "r", calendarId: "primary" },
    settings: { morningTime: "07:00" },
  })),
  loadBusy: vi.fn(async () => []),
  openTasks: vi.fn(async () => []),
  runActions: vi.fn(async (..._args: unknown[]) => [] as string[]),
}));
vi.mock("@/lib/orchestrator", () => orchestrator);

const push = vi.hoisted(() => ({ notify: vi.fn(async () => 1) }));
vi.mock("@/lib/push", () => push);

const { mailTick, MAIL_LIMITS, morningMail, mailCountsLine } = await import("@/lib/mail");

const profile = {
  user_id: "u1",
  timezone: "Europe/Zurich",
  gmail_enabled: true,
  google_refresh_token: "r",
  first_name: "Joe",
  settings: {},
  subscription_status: "active",
};
// 8 h 30 à Zurich.
const now = Date.parse("2026-12-21T07:30:00Z");
const noPause = async () => {};

const analysis = (over: Record<string, unknown> = {}) => ({
  important: true,
  category: "personnel",
  summary: "Léa te propose un café",
  events: [],
  tasks: [],
  people: [],
  notes: [],
  parcels: [],
  reply: { needed: false, draft: null },
  ...over,
});

beforeEach(() => {
  vi.stubEnv("GMAIL_ENABLED", "1");
  state.db = fakeDb({ profiles: [{ ...profile }] });
  for (const f of [gmail.gmailProfile, gmail.searchIds, gmail.historySince, gmail.getMessage, ai.analyzeMail, push.notify, orchestrator.runActions]) f.mockReset();
  gmail.gmailProfile.mockResolvedValue({ emailAddress: "joe@gmail.com", historyId: "100" });
  gmail.searchIds.mockResolvedValue(["m1", "m2"]);
  gmail.historySince.mockResolvedValue({ ids: [], historyId: "100" });
  gmail.getMessage.mockImplementation(async (_acc: unknown, id: string) => message(id));
  ai.analyzeMail.mockResolvedValue(analysis());
  push.notify.mockResolvedValue(1);
  orchestrator.runActions.mockResolvedValue([]);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("tick des mails", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("version gratuite : les mails sont lus même après l'essai", async () => {
    state.db = fakeDb({ profiles: [{ ...profile, subscription_status: "none", trial_ends_at: "2026-12-01T00:00:00Z" }] });
    expect(await mailTick(now, noPause)).toMatchObject({ users: 1, processed: 2 });
  });

  it("Gmail pas en service : rien n'est lu ni annoncé, même pour un compte déjà relié", async () => {
    vi.stubEnv("GMAIL_ENABLED", "");
    expect(await mailTick(now, noPause)).toEqual({ users: 0, processed: 0, skipped: 0, failed: 0, notified: 0 });
    expect(gmail.searchIds).not.toHaveBeenCalled();
    expect(ai.analyzeMail).not.toHaveBeenCalled();
    const ctx = await orchestrator.loadCtx("u1", profile);
    expect(await morningMail(ctx as never, "2026-12-21")).toEqual([]);
  });

  it("abonnement en service, sans essai ni abonnement : aucun mail lu, aucun appel à Claude", async () => {
    vi.stubEnv("BILLING_ENABLED", "1");
    state.db = fakeDb({ profiles: [{ ...profile, subscription_status: "canceled", trial_ends_at: "2026-12-01T00:00:00Z" }] });
    expect(await mailTick(now, noPause)).toMatchObject({ users: 0, processed: 0 });
    expect(gmail.searchIds).not.toHaveBeenCalled();
    expect(ai.analyzeMail).not.toHaveBeenCalled();
  });

  it("premier import : inscrit les mails des 14 derniers jours, les lit une fois et garde le curseur", async () => {
    expect(await mailTick(now, noPause)).toEqual({ users: 1, processed: 2, skipped: 0, failed: 0, notified: 0 });
    expect(gmail.searchIds.mock.calls[0][1]).toContain("newer_than:14d");
    expect(state.db.tables.mail_sync[0]).toMatchObject({ history_id: "100", email: "joe@gmail.com", locked_until: null, last_error: null });
    expect(state.db.tables.mail_messages.map((m) => [m.gmail_id, m.status, m.important, m.subject])).toEqual([
      ["m1", "done", true, "Sujet m1"],
      ["m2", "done", true, "Sujet m2"],
    ]);

    // Tick suivant : l'historique renvoie un mail déjà lu et un nouveau. Seul le nouveau passe par Claude.
    gmail.historySince.mockResolvedValue({ ids: ["m2", "m3"], historyId: "120" });
    expect(await mailTick(now + 15 * 60_000, noPause)).toMatchObject({ processed: 1 });
    expect(gmail.historySince).toHaveBeenCalledWith(expect.anything(), "100");
    expect(ai.analyzeMail).toHaveBeenCalledTimes(3);
    expect(state.db.tables.mail_sync[0].history_id).toBe("120");
  });

  it("deux ticks qui se chevauchent : le second ne touche à rien", async () => {
    state.db.tables.mail_sync = [{ owner: "u1", history_id: "100", email: null, locked_until: new Date(now + 60_000).toISOString() }];
    expect(await mailTick(now, noPause)).toMatchObject({ processed: 0, failed: 0 });
    expect(gmail.historySince).not.toHaveBeenCalled();
    // Verrou expiré (tick planté) : le suivant reprend.
    expect(await mailTick(now + 5 * 60_000, noPause)).toMatchObject({ failed: 0 });
    expect(gmail.historySince).toHaveBeenCalledTimes(1);
  });

  it("un mail déjà réservé par un autre tick n'est pas relu", async () => {
    state.db.tables.mail_sync = [{ owner: "u1", history_id: "100", email: null, locked_until: null }];
    state.db.tables.mail_messages = [{ id: "r1", owner: "u1", gmail_id: "m1", status: "processing", attempts: 1, created_at: "2026-12-21T07:00:00Z" }];
    await mailTick(now, noPause);
    expect(gmail.getMessage).not.toHaveBeenCalled();
  });

  it("promotions et réseaux sociaux : ignorés sans appeler Claude", async () => {
    gmail.getMessage.mockImplementation(async (_acc: unknown, id: string) => message(id, id === "m1" ? ["CATEGORY_PROMOTIONS"] : ["SPAM"]));
    expect(await mailTick(now, noPause)).toMatchObject({ processed: 0, skipped: 2 });
    expect(ai.analyzeMail).not.toHaveBeenCalled();
    expect(state.db.tables.mail_messages.map((m) => m.category)).toEqual(["promotions", "spam"]);
  });

  it("lit au plus quelques mails par tick, avec une pause entre deux", async () => {
    gmail.searchIds.mockResolvedValue(Array.from({ length: 20 }, (_, i) => `m${i}`));
    const pause = vi.fn(async () => {});
    expect(await mailTick(now, pause)).toMatchObject({ processed: MAIL_LIMITS.perUser });
    expect(pause).toHaveBeenCalledTimes(MAIL_LIMITS.perUser - 1);
    expect(pause).toHaveBeenCalledWith(MAIL_LIMITS.delayMs);
    expect(state.db.tables.mail_messages.filter((m) => m.status === "pending")).toHaveLength(20 - MAIL_LIMITS.perUser);
  });

  it("budget du tick écoulé : ne commence plus de mail, le reste attend le tick suivant (ELIO-38)", async () => {
    gmail.searchIds.mockResolvedValue(Array.from({ length: 6 }, (_, i) => `m${i}`));
    let clock = 1_000_000;
    const spy = vi.spyOn(Date, "now").mockImplementation(() => clock);
    // Chaque lecture par Claude « dure » 20 s ; budget de 30 s : deux mails commencés, pas un de plus.
    ai.analyzeMail.mockImplementation(async () => {
      clock += 20_000;
      return analysis();
    });
    expect(await mailTick(now, noPause, 30_000)).toMatchObject({ processed: 2 });
    spy.mockRestore();
    expect(state.db.tables.mail_messages.filter((m) => m.status === "pending")).toHaveLength(4);
    expect(state.db.tables.mail_messages.some((m) => m.status === "processing")).toBe(false);
  });

  it("une erreur passagère : réessayé au tick suivant, abandonné après 3 essais", async () => {
    gmail.searchIds.mockResolvedValue(["m1"]);
    ai.analyzeMail.mockRejectedValue(new Error("surchargé"));
    for (let i = 0; i < 4; i++) await mailTick(now + i * 15 * 60_000, noPause);
    expect(ai.analyzeMail).toHaveBeenCalledTimes(MAIL_LIMITS.maxAttempts);
    expect(state.db.tables.mail_messages[0]).toMatchObject({ status: "error", attempts: 3 });
  });

  it("range rendez-vous, colis et brouillon, sans doublon si le même colis revient", async () => {
    gmail.searchIds.mockResolvedValue(["m1"]);
    ai.analyzeMail.mockResolvedValue(
      analysis({
        events: [{ title: "Café avec Léa", date: "2026-12-27", start: "10:00", end: null, durationMin: 60, people: ["Léa"] }],
        parcels: [{ merchant: "Galaxus", carrier: "La Poste", trackingNumber: null, orderNumber: "A1", description: "Casque", expectedDate: "2026-12-23", status: "ordered" }],
        reply: { needed: true, draft: "Oui avec plaisir !" },
      }),
    );
    await mailTick(now, noPause);
    expect(orchestrator.runActions).toHaveBeenCalledTimes(1);
    expect(orchestrator.runActions.mock.calls[0][1]).toMatchObject([{ type: "add_event", title: "Café avec Léa" }]);
    expect(state.db.tables.parcels).toHaveLength(1);
    expect(state.db.tables.mail_drafts[0]).toMatchObject({ to_addr: '"Léa" <lea@x.ch>', subject: "Re: Sujet m1", in_reply_to: "<m1@x.ch>", status: "pending" });

    // Avis d'expédition de la même commande : le colis est complété, pas dupliqué.
    gmail.historySince.mockResolvedValue({ ids: ["m2"], historyId: "130" });
    ai.analyzeMail.mockResolvedValue(
      analysis({
        parcels: [{ merchant: "Galaxus", carrier: null, trackingNumber: "99.00.123456.12345678", orderNumber: "A1", description: null, expectedDate: "2026-12-22", status: "shipped" }],
      }),
    );
    await mailTick(now + 15 * 60_000, noPause);
    expect(state.db.tables.parcels).toHaveLength(1);
    expect(state.db.tables.parcels[0]).toMatchObject({ status: "shipped", tracking_number: "990012345612345678", expected_date: "2026-12-22", carrier: "poste_ch" });
  });

  it("historique expiré : repart d'une recherche sans relire les mails connus", async () => {
    state.db.tables.mail_sync = [{ owner: "u1", history_id: "5", email: "joe@gmail.com", locked_until: null }];
    state.db.tables.mail_messages = [{ id: "r1", owner: "u1", gmail_id: "m1", status: "done", attempts: 1, created_at: "2026-12-20T07:00:00Z" }];
    gmail.historySince.mockResolvedValue(null);
    expect(await mailTick(now, noPause)).toMatchObject({ processed: 1 });
    expect(gmail.getMessage).toHaveBeenCalledTimes(1);
    expect(gmail.getMessage.mock.calls[0][1]).toBe("m2");
  });
});

describe("rappels de colis", () => {
  const parcel = (over: Record<string, unknown>) => ({
    id: "p1",
    owner: "u1",
    dedupe_key: "o:galaxus:a1",
    merchant: "Galaxus",
    carrier: "poste_ch",
    status: "shipped",
    expected_date: "2026-12-22",
    notified_eve_at: null,
    notified_day_at: null,
    received_at: null,
    ...over,
  });

  it("la veille au soir, une seule fois", async () => {
    gmail.searchIds.mockResolvedValue([]);
    state.db.tables.parcels = [parcel({})];
    const evening = Date.parse("2026-12-21T17:30:00Z"); // 18 h 30 à Zurich
    expect(await mailTick(evening, noPause)).toMatchObject({ notified: 1 });
    expect(push.notify).toHaveBeenCalledWith("u1", "Un colis arrive demain", expect.stringContaining("Galaxus (La Poste)"), "/mail");
    expect(await mailTick(evening + 15 * 60_000, noPause)).toMatchObject({ notified: 0 });
    expect(push.notify).toHaveBeenCalledTimes(1);
  });

  it("le jour même : cité dans la to-do du matin, puis plus de rappel séparé", async () => {
    gmail.searchIds.mockResolvedValue([]);
    state.db.tables.parcels = [parcel({ expected_date: "2026-12-21" })];
    state.db.tables.mail_drafts = [{ id: "d1", owner: "u1", status: "pending" }];
    const ctx = await orchestrator.loadCtx("u1", profile);
    expect(await morningMail(ctx as never, "2026-12-21")).toEqual(["Colis attendu : Galaxus (La Poste)", "Courrier : 1 réponse à valider"]);
    expect(await mailTick(now, noPause)).toMatchObject({ notified: 0 });
    expect(push.notify).not.toHaveBeenCalled();
  });

  it("sans Gmail, la to-do du matin ne change pas", async () => {
    const ctx = await orchestrator.loadCtx("u1", { ...profile, gmail_enabled: false });
    expect(await morningMail(ctx as never, "2026-12-21")).toEqual([]);
  });

  it("ligne courrier", () => {
    expect(mailCountsLine(0, 0)).toBeNull();
    expect(mailCountsLine(3, 0)).toBe("Courrier : 3 mails importants");
    expect(mailCountsLine(1, 2)).toBe("Courrier : 1 mail important, 2 réponses à valider");
  });
});
