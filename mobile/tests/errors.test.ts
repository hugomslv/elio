import { describe, expect, it } from "vitest";
import { chatNotice, errorMessage, GENERIC_ERROR } from "../lib/errors";

const SITE = "https://elio.ch";

describe("chatNotice", () => {
  it("402 : reprend le texte du serveur et l'adresse de la page de prix", () => {
    const n = chatNotice(402, { error: "Ton essai est terminé.", code: "subscription_required", url: "https://elio.ch/prix" }, SITE);
    expect(n.text).toBe("Ton essai est terminé.");
    expect(n.action).toEqual({ label: "Voir les abonnements", url: "https://elio.ch/prix" });
  });

  it("402 sans url ni texte : repli sur le site", () => {
    const n = chatNotice(402, {}, SITE);
    expect(n.action?.url).toBe("https://elio.ch/prix");
    expect(n.text).toMatch(/abonne/i);
  });

  it("402 : refuse une url qui n'est pas http(s)", () => {
    expect(chatNotice(402, { url: "javascript:alert(1)" }, SITE).action?.url).toBe("https://elio.ch/prix");
  });

  it("429 : texte du serveur, sans bouton", () => {
    const n = chatNotice(429, { error: "Tu as envoyé 50 messages aujourd'hui." }, SITE);
    expect(n).toEqual({ text: "Tu as envoyé 50 messages aujourd'hui." });
  });

  it("500 : ne montre pas le détail technique", () => {
    const n = chatNotice(500, { error: "TypeError: cannot read properties of undefined" }, SITE);
    expect(n.text).toBe(`Elio n'a pas pu répondre. ${GENERIC_ERROR}`);
  });
});

describe("errorMessage", () => {
  it("réseau absent", () => expect(errorMessage(0, {})).toMatch(/connexion/));
  it("4xx avec texte", () => expect(errorMessage(403, { error: "Accès refusé." })).toBe("Accès refusé."));
  it("4xx sans texte", () => expect(errorMessage(404, {})).toBe(GENERIC_ERROR));
});
