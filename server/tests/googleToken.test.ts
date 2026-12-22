import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type FakeDb } from "./helpers/fakeDb";
import type { Profile } from "@/lib/db";

const state = vi.hoisted(() => ({ db: null as unknown as FakeDb }));
vi.mock("@/lib/db", () => ({
  db: () => state.db.client,
  unwrap: <T,>(res: { data: T; error: { message: string } | null }) => {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  },
}));

const { GOOGLE_TOKEN_PREFIX, googleAccountOf, googleStatus, readGoogleToken, sealGoogleToken } = await import("@/lib/googleToken");
const { profileView } = await import("@/lib/profile");

const key = randomBytes(32);
const PLAIN = "1//0gSecretRefreshToken";

const profile = (token: string | null): Profile =>
  ({ user_id: "u1", google_refresh_token: token, google_calendar_id: "primary", gmail_enabled: true, settings: {} }) as unknown as Profile;

describe("format chiffré du jeton Google", () => {
  it("chiffre avec un préfixe de version reconnaissable, jamais le jeton en clair", () => {
    const sealed = sealGoogleToken(PLAIN, key);
    expect(sealed.startsWith(`${GOOGLE_TOKEN_PREFIX}v1.`)).toBe(true);
    expect(sealed).not.toContain("Secret");
    expect(sealGoogleToken(PLAIN, key)).not.toBe(sealed);
    expect(readGoogleToken(sealed, key)).toEqual({ status: "ok", token: PLAIN, legacy: false });
  });

  it("refuse de chiffrer sans clé", () => {
    expect(() => sealGoogleToken(PLAIN, null)).toThrow(/CALENDAR_SECRET_KEY/);
  });

  it("reconnaît un ancien jeton en clair (à migrer)", () => {
    expect(readGoogleToken(PLAIN, key)).toEqual({ status: "ok", token: PLAIN, legacy: true });
    expect(readGoogleToken(PLAIN, null)).toEqual({ status: "ok", token: PLAIN, legacy: true });
    expect(readGoogleToken(null, key)).toEqual({ status: "none" });
  });

  it("clé absente, changée ou donnée abîmée : à reconnecter", () => {
    const sealed = sealGoogleToken(PLAIN, key);
    expect(readGoogleToken(sealed, null)).toEqual({ status: "reconnect", reason: "key_missing" });
    expect(readGoogleToken(sealed, randomBytes(32))).toEqual({ status: "reconnect", reason: "unreadable" });
    expect(readGoogleToken(`${GOOGLE_TOKEN_PREFIX}v1.abc`, key)).toEqual({ status: "reconnect", reason: "unreadable" });
    // Tag GCM tronqué refusé (exigence reprise de calendars/secret.ts).
    const [v, iv, tag, data] = sealed.slice(GOOGLE_TOKEN_PREFIX.length).split(".");
    const short = Buffer.from(tag, "base64url").subarray(0, 4).toString("base64url");
    expect(readGoogleToken(GOOGLE_TOKEN_PREFIX + [v, iv, short, data].join("."), key).status).toBe("reconnect");
  });

  it("statut montré à l'app", () => {
    expect(googleStatus(null, key)).toBe("disconnected");
    expect(googleStatus(PLAIN, key)).toBe("connected");
    expect(googleStatus(sealGoogleToken(PLAIN, key), null)).toBe("reconnect");
  });
});

describe("GET /api/profile : jeton illisible", () => {
  afterEach(() => {
    delete process.env.CALENDAR_SECRET_KEY;
  });

  it("renvoie googleStatus « reconnect », Google et Gmail déconnectés, sans le jeton", () => {
    const sealed = sealGoogleToken(PLAIN, key);
    const view = profileView(profile(sealed), null);
    expect(view).toMatchObject({ googleStatus: "reconnect", googleConnected: false, gmailConnected: false });
    process.env.CALENDAR_SECRET_KEY = key.toString("hex");
    expect(profileView(profile(sealed), null)).toMatchObject({ googleStatus: "connected", googleConnected: true, gmailConnected: false });
    process.env.GMAIL_ENABLED = "1";
    expect(profileView(profile(sealed), null).gmailConnected).toBe(true);
    delete process.env.GMAIL_ENABLED;
    expect(JSON.stringify(profileView(profile(sealed), null))).not.toContain(sealed);
  });
});

describe("migration paresseuse", () => {
  beforeEach(() => {
    state.db = fakeDb({ profiles: [{ user_id: "u1", google_refresh_token: PLAIN }] });
  });

  it("utilise l'ancien jeton en clair puis le réécrit chiffré", async () => {
    const acc = await googleAccountOf(profile(PLAIN), key);
    expect(acc).toEqual({ refreshToken: PLAIN, calendarId: "primary" });
    const stored = state.db.tables.profiles[0].google_refresh_token as string;
    expect(stored.startsWith(GOOGLE_TOKEN_PREFIX)).toBe(true);
    expect(readGoogleToken(stored, key)).toEqual({ status: "ok", token: PLAIN, legacy: false });
    // Relu chiffré : plus rien à réécrire.
    expect(await googleAccountOf(profile(stored), key)).toEqual({ refreshToken: PLAIN, calendarId: "primary" });
    expect(state.db.tables.profiles[0].google_refresh_token).toBe(stored);
  });

  it("n'écrase pas une reconnexion faite entre-temps", async () => {
    state.db.tables.profiles[0].google_refresh_token = "gtok:v1.nouveau";
    await googleAccountOf(profile(PLAIN), key);
    expect(state.db.tables.profiles[0].google_refresh_token).toBe("gtok:v1.nouveau");
  });

  it("sans clé : l'ancien jeton reste utilisable et n'est pas touché", async () => {
    expect(await googleAccountOf(profile(PLAIN), null)).toEqual({ refreshToken: PLAIN, calendarId: "primary" });
    expect(state.db.tables.profiles[0].google_refresh_token).toBe(PLAIN);
  });

  it("jeton chiffré illisible : pas d'accès Google (null), sans erreur", async () => {
    expect(await googleAccountOf(profile(sealGoogleToken(PLAIN, key)), randomBytes(32))).toBeNull();
    expect(await googleAccountOf(profile(null), key)).toBeNull();
  });
});
