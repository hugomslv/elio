import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type FakeDb } from "./helpers/fakeDb";

const state = vi.hoisted(() => ({ db: null as unknown as FakeDb, gmailEnabled: true }));
vi.mock("@/lib/db", () => ({
  db: () => state.db.client,
  unwrap: <T,>(res: { data: T; error: { message: string } | null }) => {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  },
}));
vi.mock("@/lib/session", () => ({ requireUser: async () => "u1", Unauthorized: class extends Error {} }));
vi.mock("@/lib/orchestrator", () => ({
  loadCtx: async (userId: string) => ({
    userId,
    profile: { user_id: userId, timezone: "Europe/Zurich", gmail_enabled: state.gmailEnabled, google_refresh_token: "r", settings: {} },
    google: { refreshToken: "r", calendarId: "primary" },
    settings: { morningTime: "07:00" },
  }),
}));
const gmail = vi.hoisted(() => ({ sendRaw: vi.fn() }));
vi.mock("@/lib/gmail", () => ({ ...gmail, GmailError: class extends Error {} }));

const sendRoute = await import("@/app/api/mail/drafts/[id]/send/route");
const draftRoute = await import("@/app/api/mail/drafts/[id]/route");
const mailRoute = await import("@/app/api/mail/route");
const parcelsRoute = await import("@/app/api/parcels/route");
const parcelRoute = await import("@/app/api/parcels/[id]/route");
const gmailRoute = await import("@/app/api/google/gmail/route");

const D1 = "0b9d6a4e-3f7a-4c1e-9a52-2d6f0e8b7c11";
const D2 = "1b9d6a4e-3f7a-4c1e-9a52-2d6f0e8b7c12";
const P1 = "2b9d6a4e-3f7a-4c1e-9a52-2d6f0e8b7c13";
const req = (path: string, method = "GET", body?: unknown) =>
  new Request(`http://localhost${path}`, { method, ...(body !== undefined ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}) });

beforeEach(() => {
  vi.stubEnv("GMAIL_ENABLED", "1");
  state.gmailEnabled = true;
  state.db = fakeDb({
    mail_sync: [{ owner: "u1", email: "joe@gmail.com", last_sync_at: "2026-12-21T07:00:00Z" }],
    mail_drafts: [
      { id: D1, owner: "u1", to_addr: "Léa <lea@x.ch>", subject: "Re: Café", body: "Oui !", status: "pending", thread_id: "t1", in_reply_to: "<m1@x.ch>", refs: null, created_at: "2026-12-21T07:00:00Z" },
      // Brouillon d'un autre compte : jamais visible ni envoyable.
      { id: D2, owner: "u2", to_addr: "x@x.ch", subject: "Re: x", body: "x", status: "pending", created_at: "2026-12-21T07:00:00Z" },
    ],
    parcels: [{ id: P1, owner: "u1", dedupe_key: "t:1", merchant: "Galaxus", carrier: "poste_ch", tracking_number: "990012345612345678", status: "shipped", expected_date: "2099-01-01", received_at: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }],
    mail_messages: [{ id: "m1", owner: "u1", gmail_id: "g1", status: "done", important: true, from_addr: "Léa <lea@x.ch>", subject: "Café", summary: "Léa propose un café", received_at: new Date().toISOString() }],
    profiles: [{ user_id: "u1", gmail_enabled: true }],
  });
  gmail.sendRaw.mockReset().mockResolvedValue("sent-1");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("envoi d'un brouillon", () => {
  it("refuse sans confirmation explicite, et n'envoie rien", async () => {
    const res = await sendRoute.POST(req(`/api/mail/drafts/${D1}/send`, "POST", {}));
    expect(res.status).toBe(400);
    expect(gmail.sendRaw).not.toHaveBeenCalled();
  });

  it("envoie une fois après validation ; un second tap ne renvoie rien", async () => {
    const res = await sendRoute.POST(req(`/api/mail/drafts/${D1}/send`, "POST", { confirm: true }));
    expect(res.status).toBe(200);
    expect(gmail.sendRaw).toHaveBeenCalledTimes(1);
    const [, raw, threadId] = gmail.sendRaw.mock.calls[0];
    expect(threadId).toBe("t1");
    const mime = Buffer.from(raw, "base64url").toString("utf8");
    expect(mime).toContain("From: joe@gmail.com");
    expect(mime).toContain("In-Reply-To: <m1@x.ch>");
    expect(state.db.tables.mail_drafts[0]).toMatchObject({ status: "sent", gmail_sent_id: "sent-1" });

    const again = await sendRoute.POST(req(`/api/mail/drafts/${D1}/send`, "POST", { confirm: true }));
    expect(again.status).toBe(404);
    expect(gmail.sendRaw).toHaveBeenCalledTimes(1);
  });

  it("Gmail refuse : 502 et le brouillon reste à valider", async () => {
    gmail.sendRaw.mockRejectedValue(new Error("quota"));
    const res = await sendRoute.POST(req(`/api/mail/drafts/${D1}/send`, "POST", { confirm: true }));
    expect(res.status).toBe(502);
    expect(state.db.tables.mail_drafts[0].status).toBe("pending");
  });

  it("mail parti mais base indisponible : le brouillon ne redevient jamais envoyable", async () => {
    const client = state.db.client as unknown as { from: (t: string) => { update: (p: Record<string, unknown>) => unknown } };
    const from = client.from.bind(client);
    client.from = (t: string) => {
      const q = from(t);
      const update = q.update.bind(q);
      q.update = (patch: Record<string, unknown>) => {
        if (patch.status === "sent") throw new Error("base indisponible");
        if (patch.status === "pending") throw new Error("ne doit pas revenir à pending");
        return update(patch);
      };
      return q;
    };
    const res = await sendRoute.POST(req(`/api/mail/drafts/${D1}/send`, "POST", { confirm: true }));
    expect(res.status).toBe(200);
    expect(state.db.tables.mail_drafts[0].status).toBe("sending");
    expect((await sendRoute.POST(req(`/api/mail/drafts/${D1}/send`, "POST", { confirm: true }))).status).toBe(404);
    expect(gmail.sendRaw).toHaveBeenCalledTimes(1);
  });

  it("le brouillon d'un autre compte est introuvable", async () => {
    expect((await sendRoute.POST(req(`/api/mail/drafts/${D2}/send`, "POST", { confirm: true }))).status).toBe(404);
    expect(gmail.sendRaw).not.toHaveBeenCalled();
  });

  it("Gmail coupé : rien ne part", async () => {
    state.gmailEnabled = false;
    expect((await sendRoute.POST(req(`/api/mail/drafts/${D1}/send`, "POST", { confirm: true }))).status).toBe(409);
    expect(gmail.sendRaw).not.toHaveBeenCalled();
  });
});

describe("modifier ou jeter un brouillon", () => {
  it("modifie le texte", async () => {
    const res = await draftRoute.PATCH(req(`/api/mail/drafts/${D1}`, "PATCH", { body: "Oui, à samedi !" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: D1, body: "Oui, à samedi !", toName: "Léa" });
  });

  it("refuse un corps invalide ou un brouillon inconnu", async () => {
    expect((await draftRoute.PATCH(req(`/api/mail/drafts/${D1}`, "PATCH", { body: "" }))).status).toBe(400);
    expect((await draftRoute.PATCH(req(`/api/mail/drafts/${D1}`, "PATCH", { to: "evil@x.ch" }))).status).toBe(400);
    expect((await draftRoute.PATCH(req(`/api/mail/drafts/${D2}`, "PATCH", { body: "x" }))).status).toBe(404);
    expect((await draftRoute.PATCH(req("/api/mail/drafts/pas-un-id", "PATCH", { body: "x" }))).status).toBe(404);
  });

  it("jette le brouillon : il ne peut plus partir", async () => {
    expect((await draftRoute.DELETE(req(`/api/mail/drafts/${D1}`, "DELETE"))).status).toBe(200);
    expect(state.db.tables.mail_drafts[0].status).toBe("discarded");
    expect((await sendRoute.POST(req(`/api/mail/drafts/${D1}/send`, "POST", { confirm: true }))).status).toBe(404);
  });
});

describe("lecture", () => {
  it("GET /api/mail : colis, mails importants et brouillons du compte seulement", async () => {
    const body = await (await mailRoute.GET(req("/api/mail"))).json();
    expect(body).toMatchObject({ connected: true, email: "joe@gmail.com" });
    expect(body.parcels).toHaveLength(1);
    expect(body.parcels[0]).toMatchObject({ label: "Galaxus (La Poste)", carrier: "La Poste" });
    expect(body.important).toEqual([expect.objectContaining({ from: "Léa", summary: "Léa propose un café" })]);
    expect(body.drafts.map((d: { id: string }) => d.id)).toEqual([D1]);
    expect(body.summary).toBe("1 mail à voir et 1 réponse prête à valider.");
  });

  it("GET /api/mail sans Gmail : vide, sans requête", async () => {
    state.gmailEnabled = false;
    expect(await (await mailRoute.GET(req("/api/mail"))).json()).toMatchObject({ connected: false, parcels: [], drafts: [] });
  });

  it("GET /api/parcels puis colis marqué reçu", async () => {
    expect(await (await parcelsRoute.GET(req("/api/parcels"))).json()).toHaveLength(1);
    expect((await parcelRoute.PATCH(req(`/api/parcels/${P1}`, "PATCH", { received: false }))).status).toBe(400);
    expect((await parcelRoute.PATCH(req(`/api/parcels/${P1}`, "PATCH", { received: true }))).status).toBe(200);
    expect(await (await parcelsRoute.GET(req("/api/parcels"))).json()).toEqual([]);
  });
});

describe("couper Gmail", () => {
  it("désactive et efface résumés, colis et brouillons du compte, pas ceux des autres", async () => {
    const res = await gmailRoute.DELETE(req("/api/google/gmail", "DELETE"));
    expect(await res.json()).toEqual({ gmailConnected: false });
    expect(state.db.tables.profiles[0].gmail_enabled).toBe(false);
    expect(state.db.tables.mail_messages).toEqual([]);
    expect(state.db.tables.parcels).toEqual([]);
    expect(state.db.tables.mail_sync).toEqual([]);
    expect(state.db.tables.mail_drafts.map((d) => d.owner)).toEqual(["u2"]);
  });
});

describe("Gmail pas en service", () => {
  beforeEach(() => vi.stubEnv("GMAIL_ENABLED", ""));

  it("ni courrier, ni colis, ni envoi, même pour un compte déjà relié", async () => {
    expect(await (await mailRoute.GET(req("/api/mail"))).json()).toMatchObject({ connected: false, parcels: [], important: [], drafts: [] });
    expect(await (await parcelsRoute.GET(req("/api/parcels"))).json()).toEqual([]);
    expect((await sendRoute.POST(req(`/api/mail/drafts/${D1}/send`, "POST", { confirm: true }))).status).toBe(409);
    expect(gmail.sendRaw).not.toHaveBeenCalled();
  });

  it("couper Gmail marche encore", async () => {
    expect((await gmailRoute.DELETE(req("/api/google/gmail", "DELETE"))).status).toBe(200);
    expect(state.db.tables.profiles[0].gmail_enabled).toBe(false);
  });
});
