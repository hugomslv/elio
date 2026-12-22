import { describe, expect, it, vi } from "vitest";
import { elioKeys } from "../lib/accountDeletion";
import { aiConsentKey, withdrawConsent } from "../lib/aiConsentLogic";

const deps = (gmail: boolean, telegram: boolean) => ({
  gmailConnected: vi.fn(async () => gmail),
  disconnectGmail: vi.fn(async () => undefined),
  telegramLinked: vi.fn(async () => telegram),
  unlinkTelegram: vi.fn(async () => undefined),
  forget: vi.fn(async () => undefined),
});

describe("accord pour l'IA", () => {
  it("un accord par compte, effacé avec le compte", () => {
    expect(aiConsentKey("a")).not.toBe(aiConsentKey("b"));
    expect(elioKeys([aiConsentKey("a")])).toHaveLength(1);
  });

  it("retrait : coupe ce qui est relié, puis oublie l'accord", async () => {
    const d = deps(true, true);
    await withdrawConsent(d);
    expect(d.disconnectGmail).toHaveBeenCalledOnce();
    expect(d.unlinkTelegram).toHaveBeenCalledOnce();
    expect(d.forget).toHaveBeenCalledOnce();
  });

  it("retrait : rien à couper si rien n'est relié", async () => {
    const d = deps(false, false);
    await withdrawConsent(d);
    expect(d.disconnectGmail).not.toHaveBeenCalled();
    expect(d.unlinkTelegram).not.toHaveBeenCalled();
    expect(d.forget).toHaveBeenCalledOnce();
  });

  it("retrait : l'accord n'est pas oublié si Gmail n'a pas pu être coupé", async () => {
    const d = deps(true, false);
    d.disconnectGmail.mockRejectedValue(new Error("hors ligne"));
    await expect(withdrawConsent(d)).rejects.toThrow("hors ligne");
    expect(d.forget).not.toHaveBeenCalled();
  });
});
