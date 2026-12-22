import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseQuestion, siteChatDailyLimit, siteChatSystem, visitorKey } from "@/lib/site-chat-core";
import { MAX_QUESTION } from "@/lib/site-chat-form";

const rpc = vi.fn();
const create = vi.fn();
vi.mock("@/lib/db", () => ({ db: () => ({ rpc }) }));
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    static APIError = class extends Error {
      status = 400;
      type = "invalid_request_error";
    };
    messages = { create };
  },
}));

const said = (text: string, stop_reason = "end_turn") => ({ stop_reason, content: [{ type: "thinking", thinking: "" }, { type: "text", text }] });
let ip = 0;

async function post(body: unknown, headers: Record<string, string> = {}) {
  const { POST } = await import("@/app/api/elio/route");
  const res = await POST(
    new Request("https://elio.example/api/elio", {
      method: "POST",
      headers: { "x-real-ip": `198.51.100.${ip++}`, ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  return { status: res.status, body: await res.json() };
}

beforeEach(() => {
  vi.stubEnv("SITE_CHAT_DAILY_LIMIT", "500");
  vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "clé-secrète");
  rpc.mockReset().mockResolvedValue({ data: "ok", error: null });
  create.mockReset().mockResolvedValue(said("Oui, avec ton lien."));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("parseQuestion", () => {
  it("borne la question et l'historique, donc le coût", () => {
    const history = Array.from({ length: 9 }, (_, i) => ({ q: `q${i}`.padEnd(900, "x"), a: "a".repeat(5000) }));
    const asked = parseQuestion({ question: "  Et Outlook ? ", history })!;
    expect(asked.question).toBe("Et Outlook ?");
    expect(asked.history.map((h) => [h.q.slice(0, 2), h.q.length, h.a.length])).toEqual([6, 7, 8].map((i) => [`q${i}`, MAX_QUESTION, 800]));
  });
  it("refuse une question vide ou trop longue, ignore un historique illisible", () => {
    for (const bad of [null, "x", {}, { question: " " }, { question: "x".repeat(MAX_QUESTION + 1) }]) expect(parseQuestion(bad)).toBeNull();
    expect(parseQuestion({ question: "Salut", history: [{ role: "system" }] })).toEqual({ question: "Salut", history: [] });
  });
});

describe("visitorKey", () => {
  const key = (ip: string, day = "2026-12-22") => visitorKey(ip, day, "clé");
  it("change avec l'adresse, le jour et la clé, sans contenir l'adresse", () => {
    expect(new Set([key("203.0.113.9"), key("203.0.113.10"), key("203.0.113.9", "2026-12-23"), visitorKey("203.0.113.9", "2026-12-22", "autre")]).size).toBe(4);
    expect(key("::ffff:203.0.113.9")).toBe(key("203.0.113.9"));
  });
  it("compte un bloc IPv6 /64 comme un seul visiteur", () => {
    expect(key("2001:db8:0:1::1")).toBe(key("2001:0DB8:0000:0001:aaaa:bbbb:cccc:dddd"));
    expect(key("2001:db8::1")).not.toBe(key("2001:db8:0:1::1"));
  });
});

describe("réglages", () => {
  it("un plafond absent, nul ou illisible éteint le chat", () => {
    for (const off of ["", "0", "-5", "beaucoup", "Infinity"]) {
      vi.stubEnv("SITE_CHAT_DAILY_LIMIT", off);
      expect(siteChatDailyLimit(), off).toBe(0);
    }
  });
  it("les consignes suivent l'état du site", () => {
    expect(siteChatSystem("liste")).toContain("Rejoindre la liste");
    expect(siteChatSystem("bientot")).not.toContain("Rejoindre la liste");
    expect(siteChatSystem("bientot")).toContain("Prix : pas encore fixé");
    // Elio répétait « la fiche ne dit rien » aux visiteurs.
    expect(siteChatSystem("liste")).not.toContain("<fiche>");
  });
});

describe("POST /api/elio", () => {
  it("réserve une réponse, puis appelle Claude avec l'historique", async () => {
    const res = await post({ question: "Et Outlook ?", history: [{ q: "HyperPlanning ?", a: "Oui." }] });
    expect(res).toEqual({ status: 200, body: { answer: "Oui, avec ton lien." } });
    expect(rpc).toHaveBeenCalledWith("take_site_chat_answer", { p_visitor: expect.stringMatching(/^[0-9a-f]{64}$/), p_visitor_limit: 3, p_limit: 500 });
    expect(create.mock.calls[0][0]).toMatchObject({
      model: "claude-haiku-5-5",
      messages: [
        { role: "user", content: "HyperPlanning ?" },
        { role: "assistant", content: "Oui." },
        { role: "user", content: "Et Outlook ?" },
      ],
    });
  });

  it("n'appelle jamais Claude quand une limite est atteinte, la base en panne ou le chat éteint", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValueOnce({ data: "visiteur", error: null });
    expect(await post({ question: "Salut" })).toEqual({ status: 429, body: { error: "visiteur" } });
    rpc.mockResolvedValueOnce({ data: "plafond", error: null });
    expect(await post({ question: "Salut" })).toEqual({ status: 503, body: { error: "plafond" } });
    rpc.mockResolvedValueOnce({ data: null, error: { message: "relation absente" } });
    expect((await post({ question: "Salut" })).status).toBe(502);
    vi.stubEnv("SITE_CHAT_DAILY_LIMIT", "0");
    expect((await post({ question: "Salut" })).status).toBe(503);
    expect(create).not.toHaveBeenCalled();
  });

  it("une demande invalide, trop grosse ou d'un autre site ne consomme rien", async () => {
    expect((await post("{")).status).toBe(400);
    expect((await post({ question: "Salut", bourrage: "x".repeat(13_000) })).status).toBe(400);
    expect((await post({ question: "Salut" }, { origin: "https://autre.example" })).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("un refus, une réponse coupée ou une panne donnent une excuse, sans journaliser la question", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    create.mockResolvedValueOnce(said("Je", "max_tokens")).mockResolvedValueOnce(said("", "refusal")).mockRejectedValueOnce(new Error("question secrète"));
    for (let i = 0; i < 3; i++) expect(await post({ question: "question secrète" })).toEqual({ status: 502, body: { error: "panne" } });
    expect(JSON.stringify(log.mock.calls)).not.toContain("secrète");
  });

  it("signale un compte Claude sans crédit, sans recopier le message", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const refused = (message: string) => create.mockRejectedValueOnce(new (Anthropic.APIError as unknown as new (m: string) => Error)(message));
    refused("Your credit balance is too low. question secrète");
    refused("messages: question secrète");
    for (let i = 0; i < 2; i++) expect((await post({ question: "Salut" })).status).toBe(502);
    const [credit, other] = log.mock.calls.map((c) => c.join(" "));
    expect(credit).toContain("crédit épuisé");
    expect(other).toContain("400 invalid_request_error");
    expect(other).not.toContain("crédit");
    expect(credit + other).not.toContain("secrète");
  });

  it("freine un visiteur trop rapide", async () => {
    const headers = { "x-real-ip": "203.0.113.9" };
    for (let i = 0; i < 30; i++) expect((await post({ question: "Salut" }, headers)).status).toBe(200);
    expect(await post({ question: "Salut" }, headers)).toEqual({ status: 429, body: { error: "debit" } });
  });
});
