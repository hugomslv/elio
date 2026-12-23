import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AI_CONSENT_VERSION, consentPatch, WEB_CONSENT_KEY, webConsent } from "@/lib/aiConsent-core";
import { ProfilePatch } from "@/lib/profile";

const settings = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
const saveWebConsent = vi.hoisted(() => vi.fn());
const answerMessage = vi.hoisted(() => vi.fn());
vi.mock("@/lib/session", () => ({ requireUser: async () => "u1", Unauthorized: class extends Error {} }));
vi.mock("@/lib/orchestrator", () => ({ loadCtx: async (userId: string) => ({ userId, profile: { user_id: userId, settings: settings.current }, google: null, settings: {} }) }));
vi.mock("@/lib/aiConsent", () => ({ saveWebConsent }));
vi.mock("@/lib/message", () => ({ answerMessage }));

const message = await import("@/app/api/tableau/message/route");
const consent = await import("@/app/api/tableau/consent/route");

const req = (url: string, method: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://localhost${url}`, { method, headers: { "content-type": "application/json", ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
const given = { [WEB_CONSENT_KEY]: { version: AI_CONSENT_VERSION, at: "2026-12-23T10:00:00.000Z" } };

beforeEach(() => {
  settings.current = {};
  saveWebConsent.mockReset().mockImplementation(async (_u: string, on: boolean) => ({ settings: consentPatch(on, Date.parse("2026-12-23T10:00:00Z")) }));
  answerMessage.mockReset().mockResolvedValue({ reply: "C'est noté.", saved: [] });
});

describe("accord pour l'IA du tableau (logique)", () => {
  it("a la même version que l'app", () => {
    const mobile = readFileSync(new URL("../../mobile/lib/aiConsentLogic.ts", import.meta.url), "utf8");
    expect(mobile).toMatch(new RegExp(`export const AI_CONSENT_VERSION = ${AI_CONSENT_VERSION};`));
  });

  it("ne vaut que donné, daté et pour la version actuelle", () => {
    expect(webConsent(given)).toEqual(given[WEB_CONSENT_KEY]);
    expect(webConsent({})).toBeNull();
    expect(webConsent(null)).toBeNull();
    expect(webConsent({ [WEB_CONSENT_KEY]: null })).toBeNull();
    expect(webConsent({ [WEB_CONSENT_KEY]: { version: AI_CONSENT_VERSION - 1, at: "2026-01-01" } })).toBeNull();
    expect(webConsent({ [WEB_CONSENT_KEY]: true })).toBeNull();
  });

  it("se donne et se retire par une fusion dans les réglages", () => {
    expect(consentPatch(true, Date.parse("2026-12-23T10:00:00Z"))).toEqual(given);
    expect(consentPatch(false)).toEqual({ [WEB_CONSENT_KEY]: null });
  });

  it("ne peut pas s'écrire par PATCH /api/profile", () => {
    expect(ProfilePatch.safeParse({ settings: { [WEB_CONSENT_KEY]: given[WEB_CONSENT_KEY] } }).success).toBe(false);
  });
});

describe("POST /api/tableau/message", () => {
  it("refuse sans accord, sans rien envoyer à l'IA", async () => {
    const res = await message.POST(req("/api/tableau/message", "POST", { text: "salut" }));
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ consentRequired: true });
    expect(answerMessage).not.toHaveBeenCalled();
  });

  it("refuse aussi un accord d'une ancienne version", async () => {
    settings.current = { [WEB_CONSENT_KEY]: { version: AI_CONSENT_VERSION - 1, at: "2026-01-01T00:00:00Z" } };
    expect((await message.POST(req("/api/tableau/message", "POST", { text: "salut" }))).status).toBe(403);
    expect(answerMessage).not.toHaveBeenCalled();
  });

  it("avec l'accord, passe par le même traitement que /api/message", async () => {
    settings.current = given;
    const res = await message.POST(req("/api/tableau/message", "POST", { text: "salut" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ reply: "C'est noté.", saved: [] });
    expect(answerMessage).toHaveBeenCalledTimes(1);
  });

  it("refuse une demande venue d'un autre site", async () => {
    settings.current = given;
    expect((await message.POST(req("/api/tableau/message", "POST", { text: "salut" }, { origin: "https://evil.example" }))).status).toBe(403);
    expect(answerMessage).not.toHaveBeenCalled();
  });
});

describe("/api/tableau/consent", () => {
  it("lit l'accord", async () => {
    settings.current = given;
    expect(await (await consent.GET(req("/api/tableau/consent", "GET"))).json()).toEqual({ version: AI_CONSENT_VERSION, consent: given[WEB_CONSENT_KEY] });
  });

  it("ne l'enregistre que pour la version affichée", async () => {
    expect((await consent.POST(req("/api/tableau/consent", "POST", { version: AI_CONSENT_VERSION + 1 }))).status).toBe(409);
    expect((await consent.POST(req("/api/tableau/consent", "POST", {}))).status).toBe(409);
    expect(saveWebConsent).not.toHaveBeenCalled();
    const res = await consent.POST(req("/api/tableau/consent", "POST", { version: AI_CONSENT_VERSION }));
    expect(await res.json()).toEqual({ consent: given[WEB_CONSENT_KEY] });
    expect(saveWebConsent).toHaveBeenCalledWith("u1", true);
  });

  it("se retire", async () => {
    const res = await consent.DELETE(req("/api/tableau/consent", "DELETE"));
    expect(await res.json()).toEqual({ consent: null });
    expect(saveWebConsent).toHaveBeenCalledWith("u1", false);
  });

  it("refuse un accord ou un retrait venu d'un autre site", async () => {
    const evil = { origin: "https://evil.example" };
    expect((await consent.POST(req("/api/tableau/consent", "POST", { version: AI_CONSENT_VERSION }, evil))).status).toBe(403);
    expect((await consent.DELETE(req("/api/tableau/consent", "DELETE", undefined, evil))).status).toBe(403);
    expect(saveWebConsent).not.toHaveBeenCalled();
  });
});
