import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type FakeDb } from "./helpers/fakeDb";

const state = vi.hoisted(() => ({ db: null as unknown as FakeDb, jar: {} as Record<string, string> }));
vi.mock("@/lib/db", () => ({
  db: () => ({
    ...(state.db.client as object),
    auth: { admin: { getUserById: async (id: string) => ({ data: { user: { email: `${id}@elio.ch` } } }) } },
  }),
  unwrap: <T,>(res: { data: T; error: { message: string } | null }) => {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  },
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name in state.jar ? { value: state.jar[name] } : undefined) }),
}));
vi.mock("@/lib/session", () => ({ requireUser: async () => "joe", Unauthorized: class extends Error {} }));
vi.mock("@/lib/orchestrator", () => ({
  loadCtx: async (userId: string) => ({ userId, profile: { user_id: userId, hyperplanning_url: null, settings: {} }, google: null, settings: {} }),
}));

const { issueToken, peekToken } = await import("@/lib/googleLink");
const { open } = await import("@/lib/calendars/secret");
const link = await import("@/app/api/microsoft/link/route");
const start = await import("@/app/api/microsoft/start/route");
const callback = await import("@/app/api/microsoft/callback/route");
const disconnect = await import("@/app/api/microsoft/route");

const BASE = "http://localhost:3000";
const key = randomBytes(32);
const submit = (body: Record<string, string>) =>
  start.POST(new Request(`${BASE}/api/microsoft/start`, { method: "POST", body: new URLSearchParams(body), headers: { origin: BASE } }));
const idToken = (claims: object) => ["h", Buffer.from(JSON.stringify(claims)).toString("base64url"), "s"].join(".");

beforeEach(() => {
  state.db = fakeDb({ google_link_tokens: [], calendar_accounts: [] });
  state.jar = {};
  process.env.MICROSOFT_CLIENT_ID = "11111111-2222-3333-4444-555555555555";
  process.env.MICROSOFT_CLIENT_SECRET = "secret-value";
  process.env.CALENDAR_SECRET_KEY = key.toString("hex");
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.MICROSOFT_CLIENT_ID;
  delete process.env.MICROSOFT_CLIENT_SECRET;
  delete process.env.CALENDAR_SECRET_KEY;
});

/** Parcourt le flux jusqu'au départ chez Microsoft ; renvoie le state posé dans l'URL et le cookie. */
async function goToMicrosoft(): Promise<string> {
  const res = await link.POST(new Request(`${BASE}/api/microsoft/link`, { method: "POST" }));
  const { url } = (await res.json()) as { url: string };
  const t = new URL(url).searchParams.get("t")!;
  const page = await start.GET(new Request(url));
  expect(await page.text()).toContain("joe@elio.ch");
  const go = await submit({ t, action: "continue" });
  expect(go.status).toBe(303);
  const location = new URL(go.headers.get("location")!);
  expect(location.host).toBe("login.microsoftonline.com");
  const st = location.searchParams.get("state")!;
  expect(go.headers.get("set-cookie")).toContain(`elio_ms_state=${st}`);
  expect(go.headers.get("set-cookie")).toContain("Path=/api/microsoft");
  return st;
}

describe("connexion Outlook (state OAuth)", () => {
  it("lien -> confirmation -> Microsoft -> retour : le refresh token est enregistré chiffré, une seule fois", async () => {
    const st = await goToMicrosoft();
    expect(await peekToken(st, ["ms_app"])).toEqual({ userId: "joe" });
    const fetchMock = vi.fn(async (_url: string) =>
      Response.json({ access_token: "at", refresh_token: "rt-super-secret", expires_in: 3600, id_token: idToken({ email: "joe@outlook.com" }) }),
    );
    vi.stubGlobal("fetch", fetchMock);
    state.jar.elio_ms_state = st;

    const res = await callback.GET(new Request(`${BASE}/api/microsoft/callback?code=abc&state=${st}`));
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("joe@outlook.com");
    expect(html).toContain("elio://calendar-connected?provider=outlook&status=connected");
    expect(res.headers.get("set-cookie")).toContain("elio_ms_state=; Path=/api/microsoft; Max-Age=0");

    const rows = state.db.tables.calendar_accounts;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ owner: "joe", provider: "outlook", account_label: "joe@outlook.com" });
    expect(String(rows[0].secret_enc)).not.toContain("rt-super-secret");
    expect(open(String(rows[0].secret_enc), key)).toBe("rt-super-secret");
    // L'échange envoie le secret de l'app à Microsoft, jamais ailleurs.
    expect(String(fetchMock.mock.calls[0][0])).toBe("https://login.microsoftonline.com/common/oauth2/v2.0/token");

    // Le même state ne sert pas deux fois.
    const again = await callback.GET(new Request(`${BASE}/api/microsoft/callback?code=abc&state=${st}`));
    expect(again.status).toBe(400);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refuse un retour dont le state ne correspond pas au cookie (autre navigateur, CSRF)", async () => {
    const st = await goToMicrosoft();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    state.jar.elio_ms_state = "autre-valeur";
    expect((await callback.GET(new Request(`${BASE}/api/microsoft/callback?code=abc&state=${st}`))).status).toBe(400);
    state.jar = {};
    expect((await callback.GET(new Request(`${BASE}/api/microsoft/callback?code=abc&state=${st}`))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(state.db.tables.calendar_accounts).toHaveLength(0);
  });

  it("annulation chez Microsoft : rien n'est relié", async () => {
    const st = await goToMicrosoft();
    state.jar.elio_ms_state = st;
    const res = await callback.GET(new Request(`${BASE}/api/microsoft/callback?error=access_denied&state=${st}`));
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("status=cancelled");
    expect(state.db.tables.calendar_accounts).toHaveLength(0);
  });

  it("les jetons Google et Microsoft ne sont pas interchangeables", async () => {
    const google = await issueToken("joe", "link");
    expect((await start.GET(new Request(`${BASE}/api/microsoft/start?t=${google.token}`))).status).toBe(400);
    expect((await submit({ t: google.token, action: "continue" })).status).toBe(400);
    const googleState = await issueToken("joe", "app");
    state.jar.elio_ms_state = googleState.token;
    expect((await callback.GET(new Request(`${BASE}/api/microsoft/callback?code=x&state=${googleState.token}`))).status).toBe(400);
  });

  it("« Ce n'est pas moi » brûle le lien", async () => {
    const { token } = await issueToken("joe", "ms_link");
    const res = await submit({ t: token, action: "refuse" });
    expect(await res.text()).toContain("Rien n'a été connecté");
    expect(await peekToken(token, ["ms_link"])).toBeNull();
  });

  it("sans clés Microsoft, pas de lien", async () => {
    delete process.env.MICROSOFT_CLIENT_ID;
    const res = await link.POST(new Request(`${BASE}/api/microsoft/link`, { method: "POST" }));
    expect(res.status).toBe(503);
  });

  it("DELETE /api/microsoft délie Outlook", async () => {
    state.db.tables.calendar_accounts.push({ id: "a1", owner: "joe", provider: "outlook", account_label: "joe@outlook.com", secret_enc: "x", is_primary: true });
    state.db.tables.calendar_accounts.push({ id: "a2", owner: "autre", provider: "outlook", account_label: "x", secret_enc: "x", is_primary: false });
    const res = await disconnect.DELETE(new Request(`${BASE}/api/microsoft`, { method: "DELETE" }));
    expect(await res.json()).toMatchObject({ primary: null, accounts: [] });
    expect(state.db.tables.calendar_accounts.map((r) => r.owner)).toEqual(["autre"]);
  });
});
