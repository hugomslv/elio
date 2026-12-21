import { describe, expect, it } from "vitest";
import { consentUrl, GMAIL_SCOPES, gmailUpdate, hasGmailScopes, SCOPES } from "@/lib/gcal";
import { googleConfirmPage, googleResultPage } from "@/lib/googlePage";
import { idAfter, overviewLine, upcomingParcels, type ParcelDbRow } from "@/lib/mail-views";

process.env.GOOGLE_CLIENT_ID = "client-test";

const scopesOf = (url: string) => new URL(url).searchParams.get("scope")!.split(" ");

describe("consentement Google", () => {
  it("autorisation incrémentale partout, Gmail seulement quand on le demande", () => {
    const calendar = new URL(consentUrl("https://elio.app/cb", "s"));
    expect(calendar.searchParams.get("include_granted_scopes")).toBe("true");
    expect(calendar.searchParams.get("access_type")).toBe("offline");
    expect(scopesOf(calendar.toString())).toEqual(SCOPES);

    const gmail = consentUrl("https://elio.app/cb", "s", { gmail: true });
    expect(scopesOf(gmail)).toEqual([...SCOPES, ...GMAIL_SCOPES]);
    expect(GMAIL_SCOPES).toEqual(["https://www.googleapis.com/auth/gmail.readonly", "https://www.googleapis.com/auth/gmail.send"]);
  });

  it("Gmail n'est actif que si les deux scopes sont accordés", () => {
    expect(hasGmailScopes([...SCOPES, ...GMAIL_SCOPES])).toBe(true);
    expect(hasGmailScopes([...SCOPES, GMAIL_SCOPES[0]])).toBe(false);
  });

  it("reconnecter l'agenda ne réactive pas un Gmail coupé, mais le coupe s'il n'est plus accordé", () => {
    expect(gmailUpdate(true, true)).toEqual({ gmail_enabled: true });
    expect(gmailUpdate(true, false)).toEqual({ gmail_enabled: false });
    expect(gmailUpdate(false, true)).toEqual({});
    expect(gmailUpdate(false, false)).toEqual({ gmail_enabled: false });
  });

  it("la page de confirmation dit qu'il s'agit de Gmail et transmet le choix", async () => {
    const html = await googleConfirmPage("tok", "joe@x.ch", { gmail: true }).text();
    expect(html).toContain("Connecter Gmail");
    expect(html).toContain('name="scope" value="gmail"');
    expect(html).toContain("n'envoie jamais un mail sans ton accord");
    expect(await googleConfirmPage("tok", "joe@x.ch").text()).not.toContain('name="scope"');
  });

  it("pages de résultat Gmail", async () => {
    expect(await googleResultPage("connected", "joe@gmail.com", { gmail: true }).text()).toContain("Gmail de");
    const missing = googleResultPage("gmail_missing", "joe@gmail.com");
    expect(missing.status).toBe(400);
    const html = await missing.text();
    expect(html).toContain("elio://google-connected?status=gmail_missing");
    expect(html).toContain("coche les deux cases Gmail");
  });
});

const parcel = (over: Partial<ParcelDbRow>): ParcelDbRow => ({
  id: "p",
  dedupe_key: "k",
  merchant: "Galaxus",
  carrier: null,
  tracking_number: null,
  order_ref: null,
  description: null,
  expected_date: null,
  status: "shipped",
  notified_eve_at: null,
  notified_day_at: null,
  received_at: null,
  created_at: "2026-12-10T00:00:00Z",
  updated_at: "2026-12-10T00:00:00Z",
  ...over,
});

describe("vues du courrier", () => {
  it("colis à venir : sans les reçus, les livrés anciens ni les vieux retards ; date la plus proche d'abord", () => {
    const list = upcomingParcels(
      [
        parcel({ id: "sans-date" }),
        parcel({ id: "jeudi", expected_date: "2026-12-24" }),
        parcel({ id: "demain", expected_date: "2026-12-22" }),
        parcel({ id: "recu", expected_date: "2026-12-22", received_at: "x" }),
        parcel({ id: "livre-hier", status: "delivered", updated_at: "2026-12-20T10:00:00Z", expected_date: "2026-12-20" }),
        parcel({ id: "livre-vieux", status: "delivered", updated_at: "2026-12-10T10:00:00Z" }),
        parcel({ id: "perdu", expected_date: "2026-12-01" }),
      ],
      "2026-12-21",
    );
    expect(list.map((p) => p.id)).toEqual(["livre-hier", "demain", "jeudi", "sans-date"]);
  });

  it("phrase d'en-tête", () => {
    expect(overviewLine({ parcelsToday: 0, important: 0, drafts: 0 })).toBe("Rien d'urgent dans ta boîte. Elio garde un œil dessus.");
    expect(overviewLine({ parcelsToday: 1, important: 0, drafts: 0 })).toBe("Un colis arrive aujourd'hui.");
    expect(overviewLine({ parcelsToday: 2, important: 3, drafts: 1 })).toBe("2 colis arrivent aujourd'hui, 3 mails à voir et 1 réponse prête à valider.");
  });

  it("identifiant dans l'URL", () => {
    const id = "0b9d6a4e-3f7a-4c1e-9a52-2d6f0e8b7c11";
    expect(idAfter(new Request(`http://x/api/mail/drafts/${id}/send`), "drafts")).toBe(id);
    expect(idAfter(new Request(`http://x/api/mail/drafts/${id.toUpperCase()}`), "drafts")).toBe(id);
    expect(idAfter(new Request("http://x/api/mail/drafts/abc/send"), "drafts")).toBeNull();
  });
});
