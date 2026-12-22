import { describe, expect, it } from "vitest";
import { splitTimes } from "../lib/emphasis";

describe("splitTimes", () => {
  it("met les heures à part", () => {
    expect(splitTimes("J'ai décalé tes révisions à 20 h 30 pour le resto. Gym à 18 h, prends ton sac.")).toEqual([
      { text: "J'ai décalé tes révisions à ", strong: false },
      { text: "20 h 30", strong: true },
      { text: " pour le resto. Gym à ", strong: false },
      { text: "18 h", strong: true },
      { text: ", prends ton sac.", strong: false },
    ]);
  });

  it("reconnaît 18h et 08:15", () => {
    expect(splitTimes("08:15 puis 18h").filter((r) => r.strong).map((r) => r.text)).toEqual(["08:15", "18h"]);
  });

  it("laisse les nombres qui ne sont pas des heures", () => {
    expect(splitTimes("3 heures de maths, 2 hiboux")).toEqual([{ text: "3 heures de maths, 2 hiboux", strong: false }]);
    expect(splitTimes("")).toEqual([]);
  });
});
