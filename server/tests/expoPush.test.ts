import { describe, expect, it } from "vitest";
import {
  buildMessages,
  chunk,
  EXPO_BATCH_SIZE,
  isExpoPushToken,
  MAX_TOKENS_PER_USER,
  parseReceiptsResponse,
  parseSendResponse,
  readReceipts,
  readTickets,
  RECEIPT_TTL_MS,
  tokensToPrune,
  type ExpoTicket,
  type StoredTicket,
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
      tickets: [{ id: "r1", token: tok(1) }],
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

describe("tokensToPrune", () => {
  const row = (i: number, day: number) => ({ token: tok(i), last_used_at: new Date(Date.UTC(2026, 11, day)).toISOString() });

  it("ne retire rien sous la limite", () => {
    expect(MAX_TOKENS_PER_USER).toBe(10);
    expect(tokensToPrune([row(1, 1), row(2, 2)])).toEqual([]);
    expect(tokensToPrune([])).toEqual([]);
  });

  it("garde les plus récemment confirmés", () => {
    const rows = [row(1, 3), row(2, 1), row(3, 5), row(4, 2)];
    expect(tokensToPrune(rows, 2)).toEqual([tok(4), tok(2)]);
    expect(tokensToPrune(Array.from({ length: 12 }, (_, i) => row(i, i + 1)))).toEqual([tok(1), tok(0)]);
  });
});

describe("parseReceiptsResponse", () => {
  it("lit les reçus par identifiant", () => {
    const data = { a: { status: "ok" }, b: { status: "error", message: "m", details: { error: "DeviceNotRegistered" } } };
    expect(parseReceiptsResponse({ data })).toEqual(data);
    expect(parseReceiptsResponse({ data: {} })).toEqual({});
  });

  it("rejette une réponse d'erreur globale ou mal formée", () => {
    expect(parseReceiptsResponse({ errors: [{ code: "INTERNAL_SERVER_ERROR" }] })).toBeNull();
    expect(parseReceiptsResponse({ data: [] })).toBeNull();
    expect(parseReceiptsResponse({ data: { a: { status: "bizarre" } } })).toBeNull();
    expect(parseReceiptsResponse({ data: { a: null } })).toBeNull();
    expect(parseReceiptsResponse(null)).toBeNull();
  });
});

describe("readReceipts", () => {
  const now = Date.parse("2026-12-21T08:00:00Z");
  const ticket = (id: string, minutesAgo: number): StoredTicket => ({
    id,
    token: tok(id.length),
    owner: "u1",
    created_at: new Date(now - minutesAgo * 60_000).toISOString(),
  });

  it("retire les tickets lus, repère les appareils désinscrits et journalise le reste", () => {
    const tickets = [ticket("a", 20), ticket("bb", 20), ticket("ccc", 20)];
    const out = readReceipts(
      tickets,
      {
        a: { status: "ok" },
        bb: { status: "error", message: "not registered", details: { error: "DeviceNotRegistered" } },
        ccc: { status: "error", message: "Too many", details: { error: "MessageRateExceeded" } },
      },
      now,
    );
    expect(out).toEqual({ settled: ["a", "bb", "ccc"], dead: [tickets[1]], errors: ["ccc : MessageRateExceeded"] });
  });

  it("un reçu pas encore prêt attend, sauf après 24 h", () => {
    const fresh = ticket("a", 20);
    const old = ticket("b", RECEIPT_TTL_MS / 60_000);
    expect(readReceipts([fresh, old], {}, now)).toEqual({ settled: ["b"], dead: [], errors: [] });
  });

  it("une erreur sans détail ne supprime pas le jeton", () => {
    expect(readReceipts([ticket("a", 20)], { a: { status: "error", message: "boom" } }, now)).toEqual({
      settled: ["a"],
      dead: [],
      errors: ["a : boom"],
    });
  });

  it("ignore les clés héritées (toString…)", () => {
    expect(readReceipts([ticket("toString", 20)], {}, now).settled).toEqual([]);
  });
});
