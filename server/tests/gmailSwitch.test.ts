import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({ requireUser: async () => "u1", Unauthorized: class extends Error {} }));
vi.mock("@/lib/orchestrator", () => ({ loadCtx: async (userId: string) => ({ userId }) }));
vi.mock("@/lib/googleLink", () => ({ issueToken: async () => ({ token: "t", expiresAt: 0 }), peekToken: async () => ({ userId: "u1", purpose: "link" }) }));
vi.mock("@/lib/db", () => ({ db: () => ({ auth: { admin: { getUserById: async () => ({ data: { user: { email: "ines@exemple.ch" } } }) } } }) }));

const link = await import("@/app/api/google/link/route");
const start = await import("@/app/api/google/start/route");
const { redirectToGoogle } = await import("@/lib/googleOAuth");
const { buildMemory } = await import("@/lib/memory");

const ask = (body?: unknown) => link.POST(new Request("https://elio.test/api/google/link", { method: "POST", ...(body ? { body: JSON.stringify(body) } : {}) }));
const scopes = async () => {
  const res = await redirectToGoogle(new Request("https://elio.test/x"), "u1", "app", { gmail: true });
  return new URL(res.headers.get("location")!).searchParams.get("scope");
};
const page = async () => (await start.GET(new Request("https://elio.test/api/google/start?t=t&gmail=1"))).text();

beforeEach(() => vi.stubEnv("GOOGLE_CLIENT_ID", "client-test"));
afterEach(() => vi.unstubAllEnvs());

describe("GMAIL_ENABLED", () => {
  it("éteint par défaut : Gmail ne peut pas être relié, Google Agenda oui", async () => {
    vi.stubEnv("GMAIL_ENABLED", "");
    expect((await ask({ gmail: true })).status).toBe(409);
    expect((await ask()).status).toBe(200);
    // Même en forçant l'adresse, Google n'est jamais interrogé sur les mails.
    expect(await scopes()).not.toContain("gmail");
    expect(await page()).not.toContain("Gmail");
  });

  it("allumé : comme avant", async () => {
    vi.stubEnv("GMAIL_ENABLED", "1");
    expect((await ask({ gmail: true })).status).toBe(200);
    expect(await scopes()).toContain("gmail.readonly");
    expect(await page()).toContain("Gmail");
  });

  it("éteint : la mémoire donnée aux IA n'a ni courrier ni colis", () => {
    const src = { now: Date.parse("2026-12-21T07:30:00Z"), tz: "Europe/Zurich", firstName: null, tasks: [], events: [], agendaError: null, people: [], notes: [], links: [], parcels: [], mails: [] };
    const files = buildMemory({ ...src, mail: false });
    expect(files.map((f) => f.path)).not.toContain("Courrier.md");
    expect(files.map((f) => f.content).join("\n")).not.toMatch(/Gmail|Courrier|Colis|colis|mails/);
  });
});
