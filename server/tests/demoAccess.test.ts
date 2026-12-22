import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_ATTEMPTS_PER_DAY, demoCodeProblem, demoConfig } from "@/lib/demoAccess-core";
import { checkEnv, formatReport } from "@/lib/envCheck";
import { fakeDb, type FakeDb } from "./helpers/fakeDb";

const state = vi.hoisted(() => ({ db: null as unknown as FakeDb, generateLink: vi.fn(), broken: false }));
vi.mock("@/lib/db", () => ({
  db: () => ({
    from: (table: string) => {
      if (state.broken) throw new Error("base injoignable pour exemple.ch 40718263");
      return (state.db.client as { from: (t: string) => unknown }).from(table);
    },
    auth: { admin: { generateLink: state.generateLink } },
  }),
}));

const { POST } = await import("@/app/api/fixed-code/route");
const { takeDemoAttempt } = await import("@/lib/demoAccess");

const EMAIL = "demo@exemple.ch";
const CODE = "40718263";
let ip = 0;
const post = (body: unknown, from = `198.51.100.${ip++}`) =>
  POST(new Request("https://elio.test/api/fixed-code", { method: "POST", headers: { "x-real-ip": from }, body: typeof body === "string" ? body : JSON.stringify(body) }));
const seen = async (res: Response) => [res.status, await res.text(), [...res.headers]];

let logs: unknown[][];
let waits: number[];
beforeEach(() => {
  vi.stubEnv("DEMO_ACCOUNT_EMAIL", " Demo@Exemple.ch ");
  vi.stubEnv("DEMO_ACCOUNT_CODE", CODE);
  state.broken = false;
  state.db = fakeDb();
  state.generateLink.mockReset().mockResolvedValue({
    data: { user: { email: EMAIL, app_metadata: { elio_demo: true } }, properties: { hashed_token: "jeton", email_otp: "11223344" } },
    error: null,
  });
  logs = [];
  waits = [];
  for (const m of ["log", "info", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation((...a) => void logs.push(a));
  vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms: number) => (waits.push(ms), queueMicrotask(fn), 0)) as never);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("réglages", () => {
  it("fermé tant que les deux variables ne sont pas remplies et bien formées", () => {
    expect(demoConfig({})).toBeNull();
    expect(demoConfig({ DEMO_ACCOUNT_EMAIL: EMAIL })).toBeNull();
    expect(demoConfig({ DEMO_ACCOUNT_CODE: CODE })).toBeNull();
    expect(demoConfig({ DEMO_ACCOUNT_EMAIL: EMAIL, DEMO_ACCOUNT_CODE: "4071826" })).toBeNull();
    expect(demoConfig({ DEMO_ACCOUNT_EMAIL: EMAIL, DEMO_ACCOUNT_CODE: CODE })).toEqual({ email: EMAIL, code: CODE });
  });

  it("refuse un code trop facile", () => {
    for (const bad of ["00000000", "12345678", "87654321", "11112222", "12121212", "19741974", "abcdefgh"]) expect(demoCodeProblem(bad)).not.toBeNull();
    expect(demoCodeProblem(CODE)).toBeNull();
  });

  it("check-env signale un mauvais code sans l'afficher", () => {
    const text = formatReport(checkEnv({ DEMO_ACCOUNT_EMAIL: EMAIL, DEMO_ACCOUNT_CODE: "12345678" }));
    expect(text).toContain("DEMO_ACCOUNT_CODE est trop facile");
    expect(text).not.toMatch(/12345678|exemple\.ch/);
  });
});

describe("POST /api/fixed-code", () => {
  it("bonne adresse et bon code : un jeton à usage unique, demandé sans pouvoir créer de compte", async () => {
    const res = await post({ email: "DEMO@exemple.ch", code: CODE });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ token: "jeton" });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(state.generateLink).toHaveBeenCalledWith({ type: "recovery", email: EMAIL });
  });

  it("tous les refus sont identiques, attendent autant et ne laissent rien dans les journaux", async () => {
    const wrongCode = await seen(await post({ email: EMAIL, code: "40718264" }));
    expect(state.generateLink).not.toHaveBeenCalled();
    const unknown = await seen(await post({ email: "autre@exemple.ch", code: CODE }));
    const garbage = await seen(await post("{"));

    state.generateLink.mockResolvedValueOnce({ data: { user: null, properties: null }, error: { code: "user_not_found", message: EMAIL } });
    const missing = await seen(await post({ email: EMAIL, code: CODE }));
    state.generateLink.mockResolvedValueOnce({ data: { user: { email: EMAIL, app_metadata: {} }, properties: { hashed_token: "x" } }, error: null });
    const unmarked = await seen(await post({ email: EMAIL, code: CODE }));
    state.broken = true;
    const down = await seen(await post({ email: EMAIL, code: CODE }));
    state.broken = false;
    vi.stubEnv("DEMO_ACCOUNT_CODE", "");
    const off = await seen(await post({ email: EMAIL, code: CODE }));

    expect(wrongCode[0]).toBe(401);
    for (const other of [unknown, garbage, missing, unmarked, down, off]) expect(other).toEqual(wrongCode);
    expect(waits).toHaveLength(7);
    expect(waits.every((ms) => ms > 500)).toBe(true);
    expect(JSON.stringify(logs)).not.toMatch(/exemple\.ch|4071826/);
  });

  it("une autre adresse ne consomme aucun essai et n'écrit rien en base", async () => {
    await post({ email: "autre@exemple.ch", code: "11111111" });
    expect(state.db.tables.site_chat_visitors ?? []).toEqual([]);
  });

  it("plafond du jour, compté en base : le bon code ne passe plus, puis passe le lendemain", async () => {
    for (let i = 0; i < DEMO_ATTEMPTS_PER_DAY; i++) expect((await post({ email: EMAIL, code: "40718264" })).status).toBe(401);
    expect((await post({ email: EMAIL, code: CODE })).status).toBe(401);
    expect(state.generateLink).not.toHaveBeenCalled();
    expect(await takeDemoAttempt(Date.now() + 86_400_000)).toBe(true);
    expect(state.db.tables.site_chat_visitors).toHaveLength(1);
  });

  it("des essais au même instant ne dépassent pas le plafond", async () => {
    const results = await Promise.all(Array.from({ length: DEMO_ATTEMPTS_PER_DAY + 15 }, () => takeDemoAttempt()));
    expect(results.filter(Boolean)).toHaveLength(DEMO_ATTEMPTS_PER_DAY);
  });

  it("frein par adresse IP", async () => {
    for (let i = 0; i < 20; i++) await post({ email: "autre@exemple.ch", code: CODE }, "192.0.2.9");
    expect((await post({ email: EMAIL, code: CODE }, "192.0.2.9")).status).toBe(401);
    expect((await post({ email: EMAIL, code: CODE })).status).toBe(200);
  });
});
