import { beforeEach, describe, expect, it, vi } from "vitest";

// La route du tick doit attendre la lecture des mails avant de répondre (ELIO-38, C1).
const mocks = vi.hoisted(() => ({
  isCron: vi.fn(() => true),
  tick: vi.fn(async () => ({ users: 2, ran: [] })),
  mailTick: vi.fn(),
}));
vi.mock("@/lib/session", () => ({ isCron: mocks.isCron }));
vi.mock("@/lib/routines", () => ({ tick: mocks.tick }));
vi.mock("@/lib/mail", () => ({ mailTick: mocks.mailTick }));

const { GET } = await import("@/app/api/cron/tick/route");
const call = () => GET(new Request("https://elio.test/api/cron/tick", { headers: { authorization: "Bearer x" } }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isCron.mockReturnValue(true);
});

describe("GET /api/cron/tick", () => {
  it("attend la fin de la lecture des mails : la réponse contient son résultat", async () => {
    const report = { users: 1, processed: 3, skipped: 0, failed: 0, notified: 1 };
    // Lecture lente : sans attente, la réponse partirait avec `mail: {}`.
    mocks.mailTick.mockImplementation(() => new Promise((ok) => setTimeout(() => ok(report), 20)));
    const res = await call();
    expect(await res.json()).toEqual({ users: 2, ran: [], mail: report });
    // Le budget laissé aux mails tient sous les 270 s, moins le temps des routines.
    const budget = mocks.mailTick.mock.calls[0][2] as number;
    expect(budget).toBeGreaterThan(260_000);
    expect(budget).toBeLessThanOrEqual(270_000);
  });

  it("une panne des mails ne fait pas échouer le tick", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.mailTick.mockRejectedValue(new Error("Gmail en panne"));
    expect(await (await call()).json()).toEqual({ users: 2, ran: [], mail: { error: true } });
    quiet.mockRestore();
  });

  it("refuse un appel sans le secret du cron", async () => {
    mocks.isCron.mockReturnValue(false);
    const res = await call();
    expect(res.status).toBe(401);
    expect(mocks.tick).not.toHaveBeenCalled();
  });
});
