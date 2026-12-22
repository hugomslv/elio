import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRateLimit } from "@/lib/rateLimit";
import { parseSignup } from "@/lib/waitlist-core";
import { CONSENT_TEXT, CONSENT_VERSION } from "@/lib/waitlist-form";

const insert = vi.fn();
vi.mock("@/lib/db", () => ({ db: () => ({ from: () => ({ insert }) }) }));

const good = { email: " Lea@Exemple.CH ", consent: CONSENT_VERSION, variant: "b", source: "tiktok", utm_source: "tiktok" };
let ip = 0;

async function post(body: unknown, headers: Record<string, string> = { "x-real-ip": `198.51.100.${ip++}` }) {
  const { POST } = await import("@/app/api/waitlist/route");
  return POST(new Request("https://elio.example/api/waitlist", { method: "POST", headers, body: typeof body === "string" ? body : JSON.stringify(body) }));
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_WAITLIST", "1");
  insert.mockReset().mockResolvedValue({ error: null });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("parseSignup", () => {
  it("normalise l'adresse et enregistre le texte de consentement du serveur", () => {
    const parsed = parseSignup({ ...good, consent_text: "texte inventé" }, [], 0);
    expect(parsed).toMatchObject({ kind: "ok", row: { email: "lea@exemple.ch", variant: "b", source: "tiktok", utm_medium: null, consent_text: CONSENT_TEXT } });
  });
  it("refuse une adresse ou une version de consentement inconnue", () => {
    for (const bad of [null, [], "x", {}, { ...good, email: "lea" }, { ...good, email: `${"a".repeat(250)}@b.ch` }, { ...good, consent: "1999" }, { ...good, consent: undefined }]) {
      expect(parseSignup(bad, [], 0)).toEqual({ kind: "invalide" });
    }
  });
  it("une provenance illisible ne fait pas perdre l'inscription", () => {
    expect(parseSignup({ ...good, variant: "z", source: 12, utm_source: "x".repeat(500) }, [], 0)).toMatchObject({
      kind: "ok",
      row: { variant: null, source: null, utm_source: "x".repeat(100) },
    });
  });
});

describe("POST /api/waitlist", () => {
  it("répond exactement pareil pour une nouvelle adresse, une adresse déjà inscrite et un robot", async () => {
    const fresh = await post(good);
    insert.mockResolvedValue({ error: { code: "23505", message: "duplicate key lea@exemple.ch" } });
    const again = await post(good);
    const calls = insert.mock.calls.length;
    const robot = await post({ ...good, site_web: "https://spam.example" });
    expect(insert.mock.calls.length).toBe(calls);
    const seen = await Promise.all([fresh, again, robot].map(async (r) => [r.status, await r.text(), [...r.headers]]));
    expect(seen[0][0]).toBe(200);
    expect(seen[1]).toEqual(seen[0]);
    expect(seen[2]).toEqual(seen[0]);
  });

  it("400 si illisible ou trop gros, 404 si la liste est fermée", async () => {
    expect((await post("{")).status).toBe(400);
    expect((await post({ ...good, bourrage: "x".repeat(5000) })).status).toBe(400);
    vi.stubEnv("NEXT_PUBLIC_WAITLIST", "0");
    expect((await post(good)).status).toBe(404);
    expect(insert).not.toHaveBeenCalled();
  });

  it("une panne de la base ne montre ni n'enregistre l'adresse dans les journaux", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    insert.mockResolvedValue({ error: { code: "42P01", message: "lea@exemple.ch" } });
    const res = await post(good);
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain("lea");
    expect(JSON.stringify(log.mock.calls)).not.toContain("lea");
  });

  it("429 après trop d'essais depuis la même adresse IP", async () => {
    const same = { "x-forwarded-for": "192.0.2.1, 10.0.0.1" };
    for (let i = 0; i < 20; i++) expect((await post(good, same)).status).toBe(200);
    expect((await post(good, same)).status).toBe(429);
  });
});

describe("createRateLimit", () => {
  it("se rouvre après la fenêtre et ne garde pas plus de maxKeys clés", () => {
    const allow = createRateLimit({ max: 1, windowMs: 100, maxKeys: 2 });
    expect([allow("a", 0), allow("a", 50), allow("a", 100)]).toEqual([true, false, true]);
    allow("b", 110);
    allow("c", 120); // « a » est oubliée
    expect(allow("a", 130)).toBe(true);
    expect(allow("c", 131)).toBe(false);
  });
});
