import { describe, expect, it, vi } from "vitest";
import { codeRefused, fixedCodeToken } from "../lib/fixedCode";

const answer = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("code fixe", () => {
  it("ne demande au serveur que si le code lui-même est refusé", () => {
    expect(codeRefused({ status: 403, code: "otp_expired" })).toBe(true);
    expect(codeRefused({ status: 429, code: "over_request_rate_limit" })).toBe(false);
    expect(codeRefused({ status: 0, name: "AuthRetryableFetchError" })).toBe(false);
    expect(codeRefused({ status: 503, name: "AuthRetryableFetchError" })).toBe(false);
    expect(codeRefused({ status: 500 })).toBe(false);
  });

  it("rend le jeton, l'adresse et le code partant dans le corps, jamais dans l'URL", async () => {
    const send = answer(200, { token: "h" });
    expect(await fixedCodeToken("https://api.test", "a@b.ch", "40718263", send)).toBe("h");
    const [url, init] = vi.mocked(send).mock.calls[0];
    expect(url).toBe("https://api.test/api/fixed-code");
    expect(JSON.parse(init!.body as string)).toEqual({ email: "a@b.ch", code: "40718263" });
  });

  it("null si refusé, illisible ou hors ligne, sans lever d'erreur", async () => {
    expect(await fixedCodeToken("https://api.test", "a@b.ch", "1", answer(401, { error: "x" }))).toBeNull();
    expect(await fixedCodeToken("https://api.test", "a@b.ch", "1", answer(200, {}))).toBeNull();
    expect(await fixedCodeToken("https://api.test", "a@b.ch", "1", vi.fn().mockRejectedValue(new TypeError("réseau")))).toBeNull();
  });
});
