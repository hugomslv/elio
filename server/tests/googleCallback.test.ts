import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type FakeDb } from "./helpers/fakeDb";

const state = vi.hoisted(() => ({ db: null as unknown as FakeDb }));
vi.mock("@/lib/db", () => ({
  db: () => state.db.client,
  unwrap: <T,>(res: { data: T; error: { message: string } | null }) => {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  },
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "state-ok" }) }) }));
vi.mock("@/lib/googleLink", () => ({ consumeToken: async () => ({ userId: "u1", purpose: "app" }) }));
const exchangeCode = vi.hoisted(() => vi.fn());
vi.mock("@/lib/gcal", async (orig) => ({ ...(await orig<typeof import("@/lib/gcal")>()), exchangeCode }));

const callback = await import("@/app/api/google/callback/route");
const { readGoogleToken } = await import("@/lib/googleToken");

const key = randomBytes(32);
const hit = () => callback.GET(new Request("http://localhost:3000/api/google/callback?state=state-ok&code=c"));

beforeEach(() => {
  state.db = fakeDb({ profiles: [{ user_id: "u1", google_refresh_token: null, gmail_enabled: false }] });
  exchangeCode.mockReset().mockResolvedValue({ refreshToken: "1//jeton-google", email: "joe@gmail.com", scopes: [] });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  delete process.env.CALENDAR_SECRET_KEY;
  vi.restoreAllMocks();
});

describe("retour de Google : jeton chiffré", () => {
  it("enregistre le refresh token chiffré, jamais en clair", async () => {
    process.env.CALENDAR_SECRET_KEY = key.toString("hex");
    const res = await hit();
    expect(await res.text()).toContain("Google Agenda est connecté");
    const stored = state.db.tables.profiles[0].google_refresh_token as string;
    expect(stored).not.toContain("jeton-google");
    expect(readGoogleToken(stored, key)).toEqual({ status: "ok", token: "1//jeton-google", legacy: false });
  });

  it("sans CALENDAR_SECRET_KEY : refuse avant d'échanger le code, rien n'est stocké", async () => {
    const res = await hit();
    expect(await res.text()).not.toContain("Google Agenda est connecté");
    expect(exchangeCode).not.toHaveBeenCalled();
    expect(state.db.tables.profiles[0].google_refresh_token).toBeNull();
  });
});
