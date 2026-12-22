import { describe, expect, it } from "vitest";
import { relativeDate, shortRelativeDate } from "../lib/relativeTime";

// Dates locales : le test ne dépend pas du fuseau de la machine.
const now = new Date(2026, 11, 21, 15, 30);
const at = (...a: [number, number, number, number?, number?]) => new Date(a[0], a[1], a[2], a[3] ?? 12, a[4] ?? 0).toISOString();

describe("relativeDate", () => {
  it("moins d'une minute : à l'instant", () => {
    expect(relativeDate(new Date(now.getTime() - 20_000).toISOString(), now)).toBe("à l'instant");
  });
  it("minutes puis heures le jour même", () => {
    expect(relativeDate(at(2026, 11, 21, 15, 18), now)).toBe("il y a 12 min");
    expect(relativeDate(at(2026, 11, 21, 9, 0), now)).toBe("il y a 6 h");
  });
  it("hier, même moins de 24 h avant", () => {
    expect(relativeDate(at(2026, 11, 20, 23, 50), now)).toBe("hier");
    expect(relativeDate(at(2026, 11, 20, 8, 0), now)).toBe("hier");
  });
  it("jours dans la semaine", () => {
    expect(relativeDate(at(2026, 11, 17), now)).toBe("il y a 4 jours");
  });
  it("date courte au-delà, avec l'année si elle diffère", () => {
    expect(relativeDate(at(2026, 2, 12), now)).toBe("12 mars");
    expect(relativeDate(at(2026, 6, 1), now)).toBe("1er juil.");
    expect(relativeDate(at(2025, 11, 3), now)).toBe("3 déc. 2025");
  });
});

describe("shortRelativeDate", () => {
  it("raccourcit pour le coin des cartes", () => {
    expect(shortRelativeDate(at(2026, 11, 21, 15, 18), now)).toBe("12 min");
    expect(shortRelativeDate(at(2026, 11, 21, 9, 0), now)).toBe("6 h");
    expect(shortRelativeDate(at(2026, 11, 20), now)).toBe("hier");
    expect(shortRelativeDate(at(2026, 11, 19), now)).toBe("2 j");
    expect(shortRelativeDate(at(2026, 2, 12), now)).toBe("12 mars");
  });
});
