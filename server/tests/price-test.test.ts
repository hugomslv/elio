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
    expect(parseSignup(signup)).toMatchObject({ kind: "ok", row: { price_chf: 5, consent_text: CONSENT_TEXTS[PRICE_CONSENT_VERSION] } });
  });
  it("sans prix, la ligne n'a pas de colonne price_chf (base sans la migration 020)", () => {
    const parsed = parseSignup({ email: "lea@exemple.ch", consent: "2026-12", price: 999 });
    expect(parsed.kind === "ok" && "price_chf" in parsed.row).toBe(false);
  });
  it("ajoute le prix à une adresse déjà inscrite, sans le dire", async () => {
    insert.mockResolvedValue({ error: { code: "23505" } });
    const res = await post("waitlist", signup);
    expect([res.status, await res.json()]).toEqual([200, { ok: true }]);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ price_chf: 5, consent_version: PRICE_CONSENT_VERSION }));
    expect(eq).toHaveBeenCalledWith("email", "lea@exemple.ch");
  });
});
