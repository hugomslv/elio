import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Routes /api/memory et /api/notes/voice : authentification, accès et validation, sans base ni Claude.
let user: string | null = "u1";
let subscription = "active";
const saveVoiceNote = vi.fn(async () => ({ id: "n1", displayTitle: "Week-end" }));
const usage = { messagesToday: 0, monthCostUsd: 0 };

vi.mock("@/lib/session", () => {
  class Unauthorized extends Error {}
  return {
    Unauthorized,
    requireUser: async () => {
      if (!user) throw new Unauthorized("non connecté");
      return user;
    },
  };
});
vi.mock("@/lib/orchestrator", () => ({
  loadCtx: async (userId: string) => ({ userId, profile: { subscription_status: subscription, trial_ends_at: null, current_period_end: null, past_due_since: null } }),
}));
vi.mock("@/lib/memoryStore", () => ({
  userMemory: async () => [
    { path: "Aujourd'hui.md", content: "# Aujourd'hui" },
    { path: "Personnes/Léa.md", content: "# Léa" },
  ],
}));
vi.mock("@/lib/usage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/usage")>()),
  loadUsageState: async () => usage,
}));
vi.mock("@/lib/voiceNote", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/voiceNote")>()),
  saveVoiceNote: (...args: unknown[]) => saveVoiceNote(...(args as [])),
}));

const memoryRoute = await import("@/app/api/memory/route");
const voiceRoute = await import("@/app/api/notes/voice/route");

afterEach(() => vi.unstubAllEnvs());

beforeEach(() => {
  user = "u1";
  subscription = "active";
  usage.monthCostUsd = 0;
  saveVoiceNote.mockClear();
});

describe("GET /api/memory", () => {
  it("JSON par défaut", async () => {
    const res = await memoryRoute.GET(new Request("http://localhost/api/memory"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { files: { path: string }[] };
    expect(body.files.map((f) => f.path)).toEqual(["Aujourd'hui.md", "Personnes/Léa.md"]);
  });
  it("zip sur demande", async () => {
    const res = await memoryRoute.GET(new Request("http://localhost/api/memory?format=zip"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/zip");
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="elio-memoire-\d{4}-\d{2}-\d{2}\.zip"$/);
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes.readUInt32LE(0)).toBe(0x04034b50);
    expect(bytes.includes(Buffer.from("Elio/Personnes/Léa.md"))).toBe(true);
  });
  it("401 sans session, en JSON comme en zip", async () => {
    user = null;
    expect((await memoryRoute.GET(new Request("http://localhost/api/memory"))).status).toBe(401);
    expect((await memoryRoute.GET(new Request("http://localhost/api/memory?format=zip"))).status).toBe(401);
  });
});

describe("POST /api/notes/voice", () => {
  const post = (body: unknown) =>
    voiceRoute.POST(new Request("http://localhost/api/notes/voice", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }));

  it("range la note dictée", async () => {
    const res = await post({ text: "  partir avec neil le week-end  " });
    expect(res.status).toBe(200);
    expect(saveVoiceNote).toHaveBeenCalledWith(expect.objectContaining({ userId: "u1" }), "partir avec neil le week-end");
  });
  it("400 pour un texte vide, sans appeler Claude", async () => {
    expect((await post({ text: "   " })).status).toBe(400);
    expect((await post({})).status).toBe(400);
    expect(saveVoiceNote).not.toHaveBeenCalled();
  });
  it("version gratuite : pas d'abonnement demandé", async () => {
    subscription = "none";
    expect((await post({ text: "idée" })).status).toBe(200);
  });
  it("abonnement en service : 402 sans abonnement, 429 au-delà du plafond", async () => {
    vi.stubEnv("BILLING_ENABLED", "1");
    subscription = "none";
    expect((await post({ text: "idée" })).status).toBe(402);
    subscription = "active";
    usage.monthCostUsd = 1000;
    expect((await post({ text: "idée" })).status).toBe(429);
    expect(saveVoiceNote).not.toHaveBeenCalled();
  });
});
