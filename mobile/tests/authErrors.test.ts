import { createClient } from "@supabase/supabase-js";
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
  it("vraies erreurs de supabase-js : une réponse 5xx n'est pas une absence de réseau", async () => {
    const failure = async (fetch: () => Promise<Response>) => {
      const c = createClient("https://exemple.invalid", "k", { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch } });
      const { error } = await c.auth.signInWithOtp({ email: "a@b.ch" });
      return sendCodeFailure(error!);
    };
    const reply = (status: number, error_code: string) => async () =>
      new Response(JSON.stringify({ code: status, error_code, msg: "x" }), { status, headers: { "content-type": "application/json" } });
    expect(await failure(reply(500, "unexpected_failure"))).toBe("refused");
    expect(await failure(reply(504, "request_timeout"))).toBe("unknown");
    expect(await failure(() => Promise.reject(new TypeError("Network request failed")))).toBe("network");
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
