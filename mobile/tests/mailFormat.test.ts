import { describe, expect, it } from "vitest";
import {
  countLabel,
  daysUntil,
  deliveryLabel,
  draftPreview,
  formatTracking,
  isDueToday,
  parcelStatusLabel,
  parcelStep,
  sendConfirm,
  draftTime,
  mailEyebrow,
  mailIcon,
  parcelHeading,
  parcelTodoNote,
} from "../lib/mailFormat";
import { googleOutcome, googleOutcomeMessage } from "../lib/googleResult";

const today = "2026-12-21"; // lundi

describe("livraison des colis", () => {
  it("compte les jours jusqu'à la date prévue", () => {
    expect(daysUntil("2026-12-21", today)).toBe(0);
    expect(daysUntil("2026-12-22", today)).toBe(1);
    expect(daysUntil("2026-12-19", today)).toBe(-2);
    expect(daysUntil(null, today)).toBeNull();
    expect(daysUntil("bientôt", today)).toBeNull();
  });

  it("dit quand le colis arrive", () => {
    expect(deliveryLabel({ expectedDate: "2026-12-21", status: "shipped" }, today)).toBe("Aujourd'hui");
    expect(deliveryLabel({ expectedDate: "2026-12-21", status: "out_for_delivery" }, today)).toBe("En livraison");
    expect(deliveryLabel({ expectedDate: "2026-12-22", status: "shipped" }, today)).toBe("Demain");
    expect(deliveryLabel({ expectedDate: "2026-12-24", status: "shipped" }, today)).toBe("Jeu. 24 déc.");
    expect(deliveryLabel({ expectedDate: "2027-01-01", status: "ordered" }, today)).toBe("1er janv.");
    expect(deliveryLabel({ expectedDate: "2026-12-18", status: "shipped" }, today)).toBe("Prévu le 18 déc.");
    expect(deliveryLabel({ expectedDate: null, status: "ordered" }, today)).toBe("Commandé");
    expect(deliveryLabel({ expectedDate: null, status: "shipped" }, today)).toBe("En route");
    expect(deliveryLabel({ expectedDate: "2026-12-21", status: "delivered" }, today)).toBe("Livré");
  });

  it("met en avant les colis du jour", () => {
    expect(isDueToday({ expectedDate: "2026-12-21", status: "shipped" }, today)).toBe(true);
    expect(isDueToday({ expectedDate: null, status: "out_for_delivery" }, today)).toBe(true);
    expect(isDueToday({ expectedDate: "2026-12-21", status: "delivered" }, today)).toBe(false);
    expect(isDueToday({ expectedDate: "2026-12-22", status: "shipped" }, today)).toBe(false);
  });

  it("détail, étape et numéro de suivi", () => {
    expect(parcelStatusLabel("shipped")).toBe("Expédié");
    expect(parcelStatusLabel("out_for_delivery")).toBe("En cours de livraison");
    expect([parcelStep("ordered"), parcelStep("delivered")]).toEqual([1, 4]);
    expect(formatTracking("990012345612345678")).toBe("9900 1234 5612 3456 78");
  });
});

describe("brouillons", () => {
  it("aperçu sur une ligne, coupé proprement", () => {
    expect(draftPreview("Salut Léa,\n\nOui pour samedi !\n")).toBe("Salut Léa, Oui pour samedi !");
    const long = draftPreview("mot ".repeat(100), 20);
    expect(long.length).toBeLessThanOrEqual(20);
    expect(long.endsWith("…")).toBe(true);
  });

  it("confirmation d'envoi avec le destinataire", () => {
    expect(sendConfirm({ toName: "Léa", to: "Léa <lea@x.ch>", subject: "Re: Café" })).toEqual({
      title: "Envoyer à Léa ?",
      message: "«\u00a0Re: Café\u00a0» partira depuis ton Gmail vers lea@x.ch.",
    });
    expect(sendConfirm({ toName: "lea", to: "lea@x.ch", subject: "Re: x" }).message).toContain("vers lea@x.ch");
  });

  it("libellés au pluriel", () => {
    expect(countLabel(1, "colis", "colis")).toBe("1 colis");
    expect(countLabel(3, "réponse", "réponses")).toBe("3 réponses");
  });
});

describe("retour de la connexion Gmail", () => {
  it("Gmail non coché : message dédié", () => {
    const outcome = googleOutcome({ type: "success", url: "elio://google-connected?status=gmail_missing" });
    expect(outcome).toBe("gmail_missing");
    expect(googleOutcomeMessage(outcome)).toContain("coche les deux cases Gmail");
  });
});

describe("planche Mail v2", () => {
  it("titre du colis : marchand · description", () => {
    expect(parcelHeading({ merchant: "Zalando", description: "baskets", label: "Colis" })).toBe("Zalando · baskets");
    expect(parcelHeading({ merchant: "Zalando", description: null, label: "Colis" })).toBe("Zalando");
    expect(parcelHeading({ merchant: null, description: "baskets", label: "Colis Galaxus" })).toBe("Colis Galaxus");
  });

  it("dit ce qu'Elio fait du colis dans la to-do", () => {
    expect(parcelTodoNote({ expectedDate: "2026-12-22", status: "shipped" }, today)).toBe("Ajouté à ta to-do de demain.");
    expect(parcelTodoNote({ expectedDate: "2026-12-21", status: "shipped" }, today)).toBe("Dans ta to-do d'aujourd'hui.");
    expect(parcelTodoNote({ expectedDate: null, status: "out_for_delivery" }, today)).toBe("Dans ta to-do d'aujourd'hui.");
    expect(parcelTodoNote({ expectedDate: "2026-12-19", status: "shipped" }, today)).toMatch(/En retard/);
    expect(parcelTodoNote({ expectedDate: "2026-12-26", status: "shipped" }, today)).toMatch(/veille/);
    expect(parcelTodoNote({ expectedDate: null, status: "ordered" }, today)).toMatch(/veille/);
    expect(parcelTodoNote({ expectedDate: null, status: "delivered" }, today)).toMatch(/Reçu/);
  });

  it("ligne au-dessus du titre", () => {
    expect(mailEyebrow({ drafts: 2, parcels: 1, important: 0 })).toBe("2 à valider · 1 colis");
    expect(mailEyebrow({ drafts: 0, parcels: 0, important: 3 })).toBe("3 à voir");
    expect(mailEyebrow({ drafts: 0, parcels: 0, important: 0 })).toBeNull();
  });

  it("heure d'une réponse préparée", () => {
    const now = new Date(2026, 11, 21, 15, 0);
    expect(draftTime(new Date(2026, 11, 21, 9, 12).toISOString(), now)).toBe("09:12");
    expect(draftTime(new Date(2026, 11, 20, 9, 12).toISOString(), now)).toBe("hier");
    expect(draftTime("n'importe quoi", now)).toBe("");
  });

  it("icône selon la catégorie", () => {
    expect(mailIcon("rendez-vous")).toBe("cal");
    expect(mailIcon("facture")).toBe("note");
    expect(mailIcon(null)).toBe("mail");
  });
});
