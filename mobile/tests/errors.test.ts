import { describe, expect, it } from "vitest";
import { chatNotice, errorMessage, GENERIC_ERROR } from "../lib/errors";

describe("chatNotice", () => {
  it("402 : texte neutre, jamais de prix ni de lien de paiement", () => {
    const n = chatNotice(402, { error: "Abonne-toi pour continuer.", code: "subscription_required", url: "https://elio.ch/prix" });
    expect(n).toEqual({ text: "Elio n'est pas disponible sur ton compte pour le moment." });
  });

  it("429 : texte du serveur, sans bouton", () => {
    const n = chatNotice(429, { error: "Tu as envoyé 50 messages aujourd'hui." });
    expect(n).toEqual({ text: "Tu as envoyé 50 messages aujourd'hui." });
  });

  it("500 : ne montre pas le détail technique", () => {
    const n = chatNotice(500, { error: "TypeError: cannot read properties of undefined" });
    expect(n.text).toBe(`Elio n'a pas pu répondre. ${GENERIC_ERROR}`);
  });
});

describe("errorMessage", () => {
  it("réseau absent", () => expect(errorMessage(0, {})).toMatch(/connexion/));
  it("4xx avec texte", () => expect(errorMessage(403, { error: "Accès refusé." })).toBe("Accès refusé."));
  it("4xx sans texte", () => expect(errorMessage(404, {})).toBe(GENERIC_ERROR));
});
