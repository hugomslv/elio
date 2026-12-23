import { describe, expect, it } from "vitest";
import { asMessage, messageNudges, parsePhones, whatsappNumber, whatsappUrl, withMessages } from "../lib/messageLogic";
import { MAX_NUDGES, zonedMs, type Nudge } from "../lib/nudgeLogic";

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

  it("reste sous la limite d'iOS sans perdre un message", () => {
    const now = zonedMs("2026-12-01", "08:00", tz);
    const own = messageNudges([message("m", ["2026-12-30"])], now, tz);
    const day: Nudge[] = Array.from({ length: MAX_NUDGES }, (_, i) => ({ id: `d${i}`, at: now + i, title: "", body: "" }));
    const all = withMessages(own, day);
    expect(all).toHaveLength(MAX_NUDGES);
    expect(all.at(-1)).toBe(own[0]);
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
