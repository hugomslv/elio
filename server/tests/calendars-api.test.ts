import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type FakeDb } from "./helpers/fakeDb";

const state = vi.hoisted(() => ({ db: null as unknown as FakeDb, google: true }));
vi.mock("@/lib/db", () => ({
  db: () => state.db.client,
  unwrap: <T,>(res: { data: T; error: { message: string } | null }) => {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  },
}));
vi.mock("@/lib/session", () => ({ requireUser: async () => "u1", Unauthorized: class extends Error {} }));
vi.mock("@/lib/orchestrator", () => ({
  loadCtx: async (userId: string) => ({
    userId,
    profile: { user_id: userId, hyperplanning_url: null, settings: {} },
    google: state.google ? { refreshToken: "r", calendarId: "primary" } : null,
    settings: {},
  }),
}));
const caldav = vi.hoisted(() => ({ discover: vi.fn() }));
vi.mock("@/lib/calendars/caldav", async (orig) => ({ ...(await orig<object>()), discover: caldav.discover }));

const { IcloudAuthError } = await import("@/lib/calendars/caldav");
const { open } = await import("@/lib/calendars/secret");
const icloud = await import("@/app/api/calendars/icloud/route");
const calendars = await import("@/app/api/calendars/route");

const key = randomBytes(32);
const req = (path: string, method: string, body?: unknown) =>
  new Request(`http://localhost${path}`, { method, ...(body !== undefined ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}) });
const HOME = "https://p1-caldav.icloud.com/1/calendars/home/";

beforeEach(() => {
  state.db = fakeDb({ calendar_accounts: [] });
  state.google = true;
  process.env.CALENDAR_SECRET_KEY = key.toString("hex");
  process.env.ICLOUD_ENABLED = "1";
  caldav.discover.mockReset();
});
afterEach(() => {
  delete process.env.ICLOUD_ENABLED;
  delete process.env.CALENDAR_SECRET_KEY;
});

describe("/api/calendars/icloud", () => {
  it("vérifie les identifiants auprès d'iCloud, chiffre le mot de passe et ne le renvoie jamais", async () => {
    caldav.discover.mockResolvedValue([{ url: HOME, name: "Domicile", writable: true }]);
    const res = await icloud.POST(req("/api/calendars/icloud", "POST", { appleId: "joe@icloud.com", appPassword: " ABCD-efgh-ijkl-mnop " }));
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).not.toContain("efgh");
    expect(JSON.parse(body)).toMatchObject({ primary: "google", accounts: [{ provider: "icloud", account: "joe@icloud.com", primary: false }] });
    expect(caldav.discover).toHaveBeenCalledWith({ appleId: "joe@icloud.com", appPassword: "abcd-efgh-ijkl-mnop" });
    const row = state.db.tables.calendar_accounts[0];
    expect(row).toMatchObject({ owner: "u1", provider: "icloud", calendar_id: HOME, read_calendars: [HOME] });
    expect(String(row.secret_enc)).not.toContain("abcd");
    expect(open(String(row.secret_enc), key)).toBe("abcd-efgh-ijkl-mnop");
  });

  it("identifiants refusés : message clair, rien d'enregistré", async () => {
    caldav.discover.mockRejectedValue(new IcloudAuthError());
    const res = await icloud.POST(req("/api/calendars/icloud", "POST", { appleId: "joe@icloud.com", appPassword: "abcd-efgh-ijkl-mnop" }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("mot de passe pour app");
    expect(state.db.tables.calendar_accounts).toHaveLength(0);
  });

  it("éteint : aucune nouvelle liaison, mais un compte déjà relié se délie", async () => {
    delete process.env.ICLOUD_ENABLED;
    const res = await icloud.POST(req("/api/calendars/icloud", "POST", { appleId: "joe@icloud.com", appPassword: "abcd-efgh-ijkl-mnop" }));
    expect(res.status).toBe(503);
    expect(caldav.discover).not.toHaveBeenCalled();
    state.db.tables.calendar_accounts.push({ id: "c1", owner: "u1", provider: "icloud", account_label: "joe@icloud.com", secret_enc: "x", is_primary: false });
    expect((await icloud.DELETE(req("/api/calendars/icloud", "DELETE"))).status).toBe(200);
    expect(state.db.tables.calendar_accounts).toHaveLength(0);
  });

  it("sans clé de chiffrement, le serveur refuse avant de toucher à iCloud", async () => {
    delete process.env.CALENDAR_SECRET_KEY;
    const res = await icloud.POST(req("/api/calendars/icloud", "POST", { appleId: "joe@icloud.com", appPassword: "abcd-efgh-ijkl-mnop" }));
    expect(res.status).toBe(503);
    expect(caldav.discover).not.toHaveBeenCalled();
  });
});

describe("/api/calendars", () => {
  const link = () =>
    state.db.tables.calendar_accounts.push({ id: "c1", owner: "u1", provider: "icloud", account_label: "joe@icloud.com", secret_enc: "x", is_primary: false });

  it("choisit l'agenda principal, puis revient à Google", async () => {
    link();
    let res = await calendars.PATCH(req("/api/calendars", "PATCH", { primary: "icloud" }));
    expect((await res.json()).primary).toBe("icloud");
    expect(state.db.tables.calendar_accounts[0].is_primary).toBe(true);
    res = await calendars.PATCH(req("/api/calendars", "PATCH", { primary: "google" }));
    expect((await res.json()).primary).toBe("google");
    expect(state.db.tables.calendar_accounts[0].is_primary).toBe(false);
  });

  it("refuse un agenda non relié ou inconnu", async () => {
    expect((await calendars.PATCH(req("/api/calendars", "PATCH", { primary: "outlook" }))).status).toBe(400);
    expect((await calendars.PATCH(req("/api/calendars", "PATCH", { primary: "yahoo" }))).status).toBe(400);
    state.google = false;
    expect((await calendars.PATCH(req("/api/calendars", "PATCH", { primary: "google" }))).status).toBe(400);
  });

  it("délier iCloud efface le compte", async () => {
    link();
    const res = await icloud.DELETE(req("/api/calendars/icloud", "DELETE"));
    expect((await res.json()).accounts).toEqual([]);
    expect(state.db.tables.calendar_accounts).toHaveLength(0);
  });
});
