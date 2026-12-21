import { describe, expect, it } from "vitest";
import { isTelegramLink, telegramLabel } from "../lib/telegram";

describe("telegramLabel", () => {
  it("montre l'état de la liaison", () => {
    expect(telegramLabel(null)).toBe("");
    expect(telegramLabel({ linked: false, username: null, notify: false })).toBe("Non relié");
    expect(telegramLabel({ linked: true, username: "joe", notify: false })).toBe("@joe");
    expect(telegramLabel({ linked: true, username: null, notify: true })).toBe("Relié");
  });
});

describe("isTelegramLink", () => {
  it("accepte le lien de liaison du bot", () => {
    expect(isTelegramLink("https://t.me/elio_bot?start=abc_DEF-123")).toBe(true);
  });
  it("refuse toute autre adresse", () => {
    expect(isTelegramLink("http://t.me/elio_bot?start=abc")).toBe(false);
    expect(isTelegramLink("https://evil.example/elio_bot?start=abc")).toBe(false);
    expect(isTelegramLink("https://t.me.evil.example/elio_bot?start=abc")).toBe(false);
    expect(isTelegramLink("https://t.me/elio_bot")).toBe(false);
    expect(isTelegramLink("https://t.me/elio_bot?start=a b")).toBe(false);
  });
});
