import { describe, expect, it } from "vitest";
import { asMessage, messageNudges, parsePhones, whatsappNumber, whatsappUrl } from "../lib/messageLogic";
import { DEFAULT_NUDGES, MAX_NUDGES, planNudges, zonedMs, type Nudge } from "../lib/nudgeLogic";

const tz = "Europe/Zurich";
const message = (id: string, dates: string[]) => ({
  id,
  to: "Mathias",
  when: "tous les mercredis à 18 h",
  time: "18:00",
  upcoming: dates.map((date) => ({ date, text: `Texte du ${date}` })),
});

describe("whatsappNumber", () => {
  it("met l'indicatif du pays, quelle que soit l'écriture", () => {
    for (const raw of ["079 123 45 67", "+41 79 123 45 67", "0041 79 123 45 67", "+41 (0)79 123 45 67"]) {
      expect(whatsappNumber(raw, "ch"), raw).toBe("41791234567");
    }
    expect(whatsappNumber("06 12 34 56 78", "FR")).toBe("33612345678");
    expect(whatsappNumber("+33 6 12 34 56 78", "ch")).toBe("33612345678");
  });

  it("ne devine pas : pays inconnu ou numéro trop court", () => {
    expect(whatsappNumber("079 123 45 67", null)).toBeNull();
    expect(whatsappNumber("333 123 4567", "it")).toBeNull();
    expect(whatsappNumber("117", "ch")).toBeNull();
    expect(whatsappNumber("", "ch")).toBeNull();
  });
});

describe("whatsappUrl", () => {
  it("encode le texte ; sans numéro, WhatsApp demande à qui envoyer", () => {
    expect(whatsappUrl("41791234567", "Tu viens ? & moi")).toBe("https://wa.me/41791234567?text=Tu%20viens%20%3F%20%26%20moi");
    expect(whatsappUrl(null, "Salut")).toBe("https://wa.me/?text=Salut");
  });
});

describe("messageNudges", () => {
  it("une notif par envoi à venir, à l'heure du compte, avec le texte à ouvrir", () => {
    const now = zonedMs("2026-12-23", "19:00", tz);
    const nudges = messageNudges([message("m", ["2026-12-23", "2026-12-30"])], now, tz);
    expect(nudges).toHaveLength(1);
    expect(nudges[0]).toMatchObject({ id: "elio.nudge.message.m.2026-12-30", message: { to: "Mathias", text: "Texte du 2026-12-30" } });
    expect(new Date(nudges[0].at).toISOString()).toBe("2026-12-30T17:00:00.000Z");
  });

  const now = zonedMs("2026-12-23", "06:00", tz);
  const input = { now, tz, snoozes: {}, morningTime: "07:00", eveningTime: "21:00", serverPush: true };
  const days = ["23", "24", "25", "26", "27", "28", "29"].map((d) => ({
    date: `2026-12-${d}`,
    tasks: [],
    events: Array.from({ length: 12 }, (_, i) => ({ title: `Cours ${i}`, time: `${8 + i}`.padStart(2, "0") + ":00", end: "21:00", kind: "fixed" as const })),
  }));
  // Les plus lointaines de toutes : une simple coupe par date les perdrait.
  const later = (kind: string, count: number): Nudge[] =>
    Array.from({ length: count }, (_, i) => ({ id: `${kind}${i}`, at: now + (100 + i) * 86_400_000, title: "", body: "" }));

  it("journée, dates et messages ensemble : sous la limite d'iOS, sans perdre ni message ni date", () => {
    const out = planNudges({ ...input, days, prefs: DEFAULT_NUDGES, dates: later("date", 25), messages: later("message", 25) });
    const count = (kind: string) => out.filter((n) => n.id.startsWith(kind)).length;
    expect(out).toHaveLength(MAX_NUDGES);
    expect([count("message"), count("date"), count("elio.nudge.")]).toEqual([20, 20, 20]);
    expect(out.map((n) => n.at)).toEqual(out.map((n) => n.at).sort((a, b) => a - b));
  });

  it("« Hey boss » coupé : seuls les messages demandés partent", () => {
    const out = planNudges({ ...input, days, prefs: { ...DEFAULT_NUDGES, on: false }, dates: later("date", 3), messages: later("message", 2) });
    expect(out.map((n) => n.id)).toEqual(["message0", "message1"]);
  });
});

describe("données relues", () => {
  it("ignore ce qui est abîmé", () => {
    expect(parsePhones('{"mathias":"41791234567","x":3}')).toEqual({ mathias: "41791234567" });
    expect(parsePhones("pas du json")).toEqual({});
    expect(asMessage({ to: "Mathias", text: "Salut" })).toEqual({ to: "Mathias", text: "Salut" });
    expect(asMessage(undefined)).toBeNull();
  });
});
