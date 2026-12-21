import { describe, expect, it } from "vitest";
import {
  buildMessages,
  chunk,
  EXPO_BATCH_SIZE,
  isExpoPushToken,
  parseSendResponse,
  readTickets,
  type ExpoTicket,
} from "@/lib/expoPush-core";

const tok = (i: number) => `ExponentPushToken[tok${i}]`;

describe("isExpoPushToken", () => {
  it("accepte les jetons Expo, ancien et nouveau préfixe", () => {
    expect(isExpoPushToken("ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]")).toBe(true);
    expect(isExpoPushToken("ExpoPushToken[abc-123_DEF]")).toBe(true);
  });

  it("refuse tout le reste", () => {
    for (const v of ["", "abc", "ExponentPushToken[]", "ExponentPushToken[a b]", "xExponentPushToken[a]", 42, null, undefined]) {
      expect(isExpoPushToken(v)).toBe(false);
    }
    expect(isExpoPushToken(`ExponentPushToken[${"a".repeat(201)}]`)).toBe(false);
  });
});

describe("chunk", () => {
  it("découpe par lots de 100 par défaut", () => {
    const lots = chunk(Array.from({ length: 250 }, (_, i) => i));
    expect(EXPO_BATCH_SIZE).toBe(100);
    expect(lots.map((l) => l.length)).toEqual([100, 100, 50]);
    expect(lots[2][0]).toBe(200);
  });

  it("gère les cas limites", () => {
    expect(chunk([])).toEqual([]);
    expect(chunk([1, 2, 3, 4], 2)).toEqual([[1, 2], [3, 4]]);
    expect(chunk(Array.from({ length: 100 }, () => 0))).toHaveLength(1);
    expect(() => chunk([1], 0)).toThrow();
  });
});

describe("buildMessages", () => {
  it("un message par jeton, avec l'écran à ouvrir dans data.url", () => {
    expect(buildMessages([tok(1), tok(2)], "Bilan du soir", "Bravo", "/people")).toEqual([
      { to: tok(1), title: "Bilan du soir", body: "Bravo", data: { url: "/people" }, sound: "default", priority: "high" },
      { to: tok(2), title: "Bilan du soir", body: "Bravo", data: { url: "/people" }, sound: "default", priority: "high" },
    ]);
  });
});

describe("readTickets", () => {
  const messages = buildMessages([tok(1), tok(2), tok(3), tok(4)], "t", "b", "/");

  it("compte les envois et repère les appareils désinscrits", () => {
    const tickets: ExpoTicket[] = [
      { status: "ok", id: "r1" },
      { status: "error", message: "not registered", details: { error: "DeviceNotRegistered", expoPushToken: tok(2) } },
      { status: "error", message: "not registered", details: { error: "DeviceNotRegistered" } },
      { status: "error", message: "Message too big", details: { error: "MessageTooBig" } },
    ];
    expect(readTickets(messages, tickets)).toEqual({
      sent: 1,
      dead: [tok(2), tok(3)],
      errors: [`${tok(4)} : MessageTooBig`],
    });
  });

  it("signale un ticket manquant ou une erreur sans détail, sans supprimer le jeton", () => {
    const out = readTickets(messages, [{ status: "ok", id: "a" }, { status: "error", message: "boom" }]);
    expect(out.sent).toBe(1);
    expect(out.dead).toEqual([]);
    expect(out.errors).toEqual([`${tok(2)} : boom`, `${tok(3)} : pas de ticket`, `${tok(4)} : pas de ticket`]);
  });
});

describe("parseSendResponse", () => {
  it("lit la liste des tickets", () => {
    const data = [{ status: "ok", id: "x" }, { status: "error", message: "m" }];
    expect(parseSendResponse({ data })).toEqual(data);
  });

  it("rejette une réponse d'erreur globale ou mal formée", () => {
    expect(parseSendResponse({ errors: [{ code: "PUSH_TOO_MANY_EXPERIENCE_IDS", message: "…" }] })).toBeNull();
    expect(parseSendResponse(null)).toBeNull();
    expect(parseSendResponse({ data: [{ status: "bizarre" }] })).toBeNull();
    expect(parseSendResponse({ data: [null] })).toBeNull();
  });
});
