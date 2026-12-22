import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { testedPrices } from "@/lib/price-test";
import { choosePrice, parsePriceAnswer } from "@/lib/price-test-core";
import { parseSignup } from "@/lib/waitlist-core";
import { CONSENT_TEXTS, PRICE_CONSENT_VERSION } from "@/lib/waitlist-form";

const insert = vi.fn();
const eq = vi.fn();
const update = vi.fn(() => ({ eq }));
vi.mock("@/lib/db", () => ({ db: () => ({ from: () => ({ insert, update }) }) }));

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15";
let n = 0;
async function post(path: "offre" | "waitlist", body: unknown, userAgent = IPHONE) {
  const { POST } = path === "offre" ? await import("@/app/api/offre/route") : await import("@/app/api/waitlist/route");
  const headers = { "x-real-ip": `203.0.113.${n++}`, "user-agent": userAgent };
  return POST(new Request(`https://elio.example/api/${path}`, { method: "POST", headers, body: JSON.stringify(body) }));
}

beforeEach(() => {
  vi.stubEnv("PRICE_TEST", "5");
  vi.stubEnv("NEXT_PUBLIC_WAITLIST", "1");
  insert.mockReset().mockResolvedValue({ error: null });
  eq.mockReset().mockResolvedValue({ error: null });
  update.mockClear();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("prix testés", () => {
  it("lit PRICE_TEST et ignore le reste", () => {
    expect(testedPrices("")).toEqual([]);
    expect(testedPrices("0, 999, abc")).toEqual([]);
    expect(testedPrices("10, 5")).toEqual([5, 10]);
  });
  it("garde le même prix dans la journée et partage à peu près moitié-moitié", () => {
    const now = Date.UTC(2027, 0, 5, 12);
    const pick = (i: number) => choosePrice([5, 10], { ip: `10.0.${i >> 8}.${i & 255}`, userAgent: IPHONE, salt: "sel", now });
    expect(pick(1)).toBe(pick(1));
    const fives = Array.from({ length: 2000 }, (_, i) => pick(i)).filter((p) => p === 5).length;
    expect(fives).toBeGreaterThan(900);
    expect(fives).toBeLessThan(1100);
  });
  it("sans sel ni IP, montre le premier prix", () => {
    expect(choosePrice([5, 10], { ip: "10.0.0.1", userAgent: IPHONE, salt: undefined, now: 0 })).toBe(5);
    expect(choosePrice([5, 10], { ip: null, userAgent: IPHONE, salt: "sel", now: 0 })).toBe(5);
  });
});

describe("parsePriceAnswer", () => {
  it("une raison accompagne « raison », et seulement elle", () => {
    expect(parsePriceAnswer({ price: 5, answer: "raison", reason: "trop_cher", source: " tiktok " })).toEqual({ price_chf: 5, answer: "raison", reason: "trop_cher", source: "tiktok" });
    for (const bad of [null, {}, { price: 7, answer: "oui" }, { price: 5, answer: "peut-être" }, { price: 5, answer: "raison" }, { price: 5, answer: "oui", reason: "trop_cher" }]) {
      expect(parsePriceAnswer(bad)).toBeNull();
    }
  });
});

describe("POST /api/offre", () => {
  it("n'enregistre que le prix, la réponse, la raison et la provenance", async () => {
    expect((await post("offre", { price: 5, answer: "oui", source: "tiktok", email: "lea@exemple.ch" })).status).toBe(200);
    expect(insert).toHaveBeenCalledExactlyOnceWith({ price_chf: 5, answer: "oui", reason: null, source: "tiktok" });
  });
  it("404 si le test est éteint, 400 pour un prix qui n'est pas testé, robots non comptés", async () => {
    expect((await post("offre", { price: 10, answer: "oui" })).status).toBe(400);
    expect((await post("offre", { price: 5, answer: "vue" }, "Googlebot/2.1")).status).toBe(200);
    vi.stubEnv("PRICE_TEST", "");
    expect((await post("offre", { price: 5, answer: "oui" })).status).toBe(404);
    expect(insert).not.toHaveBeenCalled();
  });
});

describe("inscription depuis /offre", () => {
  const signup = { email: "lea@exemple.ch", consent: PRICE_CONSENT_VERSION, price: 5 };

  it("garde le prix accepté et le texte propre au test", () => {
    expect(parseSignup(signup, [5], 0)).toMatchObject({
      kind: "ok",
      row: { price_chf: 5, price_consent_version: PRICE_CONSENT_VERSION, price_consented_at: "1970-01-01T00:00:00.000Z", consent_text: CONSENT_TEXTS[PRICE_CONSENT_VERSION] },
    });
  });
  it("ignore un prix hors test ou sans le texte du test : aucune colonne de la migration 020", () => {
    for (const [body, prices] of [[signup, []], [{ ...signup, price: 10 }, [5]], [{ ...signup, consent: "2026-12" }, [5]]] as const) {
      const parsed = parseSignup(body, prices, 0);
      expect(parsed.kind === "ok" && Object.keys(parsed.row).filter((k) => k.startsWith("price"))).toEqual([]);
    }
  });
  it("ajoute le prix à une adresse déjà inscrite, sans le dire ni toucher au premier accord", async () => {
    insert.mockResolvedValue({ error: { code: "23505" } });
    const res = await post("waitlist", signup);
    expect([res.status, await res.json()]).toEqual([200, { ok: true }]);
    expect(update).toHaveBeenCalledExactlyOnceWith({ price_chf: 5, price_consent_version: PRICE_CONSENT_VERSION, price_consented_at: expect.any(String) });
    expect(eq).toHaveBeenCalledWith("email", "lea@exemple.ch");
  });
  it("test éteint : une adresse déjà inscrite n'est pas modifiée", async () => {
    vi.stubEnv("PRICE_TEST", "");
    insert.mockResolvedValue({ error: { code: "23505" } });
    expect((await post("waitlist", signup)).status).toBe(200);
    expect(update).not.toHaveBeenCalled();
  });
});
