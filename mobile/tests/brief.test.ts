import { describe, expect, it } from "vitest";
import { briefHint } from "../lib/brief";

const b = (p: Partial<Parameters<typeof briefHint>[0] & object> = {}) => ({ homePlace: null, located: false, commuteFrom: null, commuteTo: null, ...p });

describe("briefHint", () => {
  it("rien de saisi : ce que la carte apporte", () => {
    expect(briefHint(null)).toBe("La météo de ta ville et ton train, chaque matin dans ton brief.");
    expect(briefHint(b())).toBe("La météo de ta ville et ton train, chaque matin dans ton brief.");
  });

  it("ville pas encore située, trajet à moitié", () => {
    expect(briefHint(b({ homePlace: "Fribourg" }))).toContain("pas encore pu situer Fribourg");
    expect(briefHint(b({ commuteFrom: "Fribourg" }))).toBe("Indique les deux gares pour que je te donne ton train.");
  });

  it("tout est là", () => {
    expect(briefHint(b({ homePlace: "Fribourg", located: true, commuteFrom: "Fribourg", commuteTo: "Lausanne" }))).toBe(
      "Chaque matin : la météo et le train à prendre avant ton premier rendez-vous sur place.",
    );
    expect(briefHint(b({ homePlace: "Fribourg", located: true }))).toBe("Chaque matin : la météo.");
  });
});
