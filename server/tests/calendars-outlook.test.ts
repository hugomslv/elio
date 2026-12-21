import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetAccessToken, outlookProvider } from "@/lib/calendars/outlook";

type Call = { url: string; auth: string | null; body: string };

function mockFetch(handler: (url: string, body: string) => Response) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const body = typeof init.body === "string" ? init.body : String(init.body ?? "");
      calls.push({ url, auth: new Headers(init.headers).get("authorization"), body });
      return handler(url, body);
    }),
  );
  return calls;
}

const tokenReply = (access: string, refresh?: string) => Response.json({ access_token: access, refresh_token: refresh, expires_in: 3600 });

describe("fournisseur Outlook", () => {
  beforeEach(() => {
    process.env.MICROSOFT_CLIENT_ID = "id";
    process.env.MICROSOFT_CLIENT_SECRET = "secret";
    forgetAccessToken("row-1");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.MICROSOFT_CLIENT_ID;
    delete process.env.MICROSOFT_CLIENT_SECRET;
  });

  it("enregistre le nouveau refresh token donné par Microsoft et réutilise le jeton d'accès", async () => {
    const calls = mockFetch((url) => (url.includes("/token") ? tokenReply("at-1", "rt-2") : Response.json({ id: "ev" })));
    const saved: string[] = [];
    const acc = { id: "row-1", refreshToken: "rt-1", onRefreshToken: async (t: string) => void saved.push(t) };
    const p = outlookProvider(acc);
    await p.createEvent({ title: "A", start: 0, end: 1 });
    // Requête suivante : la ligne relue en base porte le nouveau refresh token.
    await outlookProvider({ ...acc, refreshToken: "rt-2" }).createEvent({ title: "B", start: 0, end: 1 });
    expect(saved).toEqual(["rt-2"]);
    expect(calls.filter((c) => c.url.includes("/token"))).toHaveLength(1);
    expect(calls.filter((c) => c.url.includes("graph.microsoft.com")).map((c) => c.auth)).toEqual(["Bearer at-1", "Bearer at-1"]);
  });

  it("ne réutilise pas le jeton d'accès d'un autre compte Microsoft relié sur la même ligne", async () => {
    let n = 0;
    const calls = mockFetch((url) => (url.includes("/token") ? tokenReply(`at-${++n}`) : Response.json({ id: "ev" })));
    const noop = async () => {};
    await outlookProvider({ id: "row-1", refreshToken: "compte-a", onRefreshToken: noop }).createEvent({ title: "A", start: 0, end: 1 });
    await outlookProvider({ id: "row-1", refreshToken: "compte-b", onRefreshToken: noop }).createEvent({ title: "B", start: 0, end: 1 });
    expect(calls.filter((c) => c.url.includes("graph.microsoft.com")).map((c) => c.auth)).toEqual(["Bearer at-1", "Bearer at-2"]);
  });

  it("ne suit pas un lien de page hors de Microsoft Graph", async () => {
    mockFetch((url) => {
      if (url.includes("/token")) return tokenReply("at");
      if (url.includes("/me/calendars?")) return Response.json({ value: [{ id: "c1" }] });
      return Response.json({ value: [], "@odata.nextLink": "https://evil.example/steal" });
    });
    const p = outlookProvider({ id: "row-1", refreshToken: "rt", onRefreshToken: async () => {} });
    await expect(p.listBusy(0, 1)).rejects.toThrow(/inattendue/);
  });
});
