import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/session", () => ({ requireUser: async () => "u1", Unauthorized: class extends Error {} }));
vi.mock("@/lib/orchestrator", () => ({ loadCtx: async (userId: string) => ({ userId, profile: { user_id: userId }, google: null, settings: {} }) }));
const deleteAccount = vi.hoisted(() => vi.fn());
vi.mock("@/lib/accountDeletion", async (orig) => ({ ...(await orig<typeof import("@/lib/accountDeletion")>()), deleteAccount }));

const route = await import("@/app/api/account/route");
const { closeStripeCustomer, customerGone } = await import("@/lib/billing");
const Stripe = (await import("stripe")).default;

const del = (body?: unknown, headers: Record<string, string> = {}) =>
  route.DELETE(
    new Request("http://localhost/api/account", { method: "DELETE", headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }),
  );

beforeEach(() => {
  deleteAccount.mockReset().mockResolvedValue({ stripe: "none", googleRevoked: null, photosRemoved: 0 });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("DELETE /api/account", () => {
  it("exige le mot de confirmation", async () => {
    expect((await del()).status).toBe(400);
    expect((await del({ confirm: "oui" })).status).toBe(400);
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it("supprime le compte de l'utilisateur connecté", async () => {
    const res = await del({ confirm: "SUPPRIMER" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ deleted: true });
    expect(deleteAccount).toHaveBeenCalledWith("u1", expect.anything());
  });

  it("refuse une demande venue d'un autre site (CSRF)", async () => {
    expect((await del({ confirm: "SUPPRIMER" }, { origin: "https://evil.example" })).status).toBe(403);
    expect((await del({ confirm: "SUPPRIMER" }, { origin: "null" })).status).toBe(403);
    expect(deleteAccount).not.toHaveBeenCalled();
    expect((await del({ confirm: "SUPPRIMER" }, { origin: "http://localhost" })).status).toBe(200);
  });

  it("échec partiel : message clair, à relancer", async () => {
    deleteAccount.mockRejectedValue(new Error("Storage en panne"));
    const res = await del({ confirm: "SUPPRIMER" });
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/Réessaie/);
  });
});

describe("closeStripeCustomer", () => {
  it("ne fait rien (sans échouer) quand Stripe n'est pas configuré", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    delete process.env.STRIPE_SECRET_KEY;
    expect(await closeStripeCustomer("cus_1", "sub_1")).toBe("skipped");
  });
});

describe("customerGone (webhook sans profil)", () => {
  it("ignore seulement l'événement d'un client Stripe supprimé", async () => {
    expect(await customerGone("cus_1", async () => ({ deleted: true }))).toBe(true);
    expect(await customerGone("cus_1", async () => ({}))).toBe(false);
    expect(await customerGone(null, async () => ({ deleted: true }))).toBe(false);
  });

  it("client introuvable : supprimé ; autre erreur Stripe : remontée", async () => {
    const missing = new Stripe.errors.StripeInvalidRequestError({ type: "invalid_request_error", code: "resource_missing", message: "No such customer" });
    expect(await customerGone("cus_1", async () => Promise.reject(missing))).toBe(true);
    const down = new Stripe.errors.StripeAPIError({ type: "api_error", message: "panne" });
    await expect(customerGone("cus_1", async () => Promise.reject(down))).rejects.toThrow("panne");
  });
});
