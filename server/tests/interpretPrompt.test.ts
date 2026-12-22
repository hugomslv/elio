import { describe, expect, it } from "vitest";
import { SYSTEM } from "@/lib/interpret";

describe("consigne de détresse", () => {
  it("donne les numéros suisses et interdit toute action", () => {
    const line = SYSTEM.split("\n").find((l) => l.startsWith("- Détresse"))!;
    for (const n of ["143", "147", "144"]) expect(line).toContain(n);
    expect(line).toContain("AUCUNE action");
  });
});
