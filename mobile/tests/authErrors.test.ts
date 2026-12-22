import { describe, expect, it } from "vitest";
import { sendCodeFailure, sendCodeMessage } from "../lib/authErrors";

describe("sendCodeFailure", () => {
  it("reconnaît l'absence de réseau", () => {
    expect(sendCodeFailure({ name: "AuthRetryableFetchError", status: 0 })).toBe("network");
    expect(sendCodeFailure({ status: 0 })).toBe("network");
  });
  it("reconnaît la limite d'envoi", () => {
    expect(sendCodeFailure({ status: 429, code: "over_email_send_rate_limit" })).toBe("rate_limit");
    expect(sendCodeFailure({ status: 400, code: "over_request_rate_limit" })).toBe("rate_limit");
  });
  it("reconnaît l'envoi refusé par le serveur d'e-mails (500)", () => {
    expect(sendCodeFailure({ status: 500, code: "unexpected_failure" })).toBe("refused");
    expect(sendCodeFailure({ status: 500 })).toBe("refused");
    expect(sendCodeMessage({ status: 500 })).toContain("réessayer n'y changera rien");
  });
  it("reconnaît une adresse refusée et les inscriptions fermées", () => {
    expect(sendCodeFailure({ status: 400, code: "email_address_invalid" })).toBe("invalid_email");
    expect(sendCodeFailure({ status: 422, code: "signup_disabled" })).toBe("closed");
  });
  it("garde le message générique sinon", () => {
    expect(sendCodeFailure({ status: 400, code: "autre" })).toBe("unknown");
    expect(sendCodeMessage({})).toBe("Impossible d'envoyer le code. Réessaie dans un instant.");
  });
});
