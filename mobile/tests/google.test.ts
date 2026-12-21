import { describe, expect, it } from "vitest";
import { googleOutcome, googleOutcomeMessage } from "../lib/googleResult";

describe("googleOutcome", () => {
  it("retour sans statut : connecté", () => {
    expect(googleOutcome({ type: "success", url: "elio://google-connected" })).toBe("connected");
  });
  it("lit le statut renvoyé par le serveur", () => {
    expect(googleOutcome({ type: "success", url: "elio://google-connected?status=expired" })).toBe("expired");
    expect(googleOutcome({ type: "success", url: "elio://google-connected?status=cancelled" })).toBe("cancelled");
    expect(googleOutcome({ type: "success", url: "elio://google-connected?status=error" })).toBe("error");
    expect(googleOutcome({ type: "success", url: "elio://google-connected?status=bizarre" })).toBe("error");
  });
  it("fenêtre fermée par l'utilisateur : annulé", () => {
    expect(googleOutcome({ type: "cancel" })).toBe("cancelled");
    expect(googleOutcome({ type: "dismiss" })).toBe("cancelled");
  });
  it("message seulement en cas d'échec", () => {
    expect(googleOutcomeMessage("connected")).toBeNull();
    expect(googleOutcomeMessage("expired")).toMatch(/expiré/);
  });
});
