import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { describe, expect, it } from "vitest";
import { Interpretation, SYSTEM } from "@/lib/interpret";

describe("consigne de détresse", () => {
  it("donne les numéros suisses et interdit toute action", () => {
    const line = SYSTEM.split("\n").find((l) => l.startsWith("- Détresse"))!;
    for (const n of ["143", "147", "144"]) expect(line).toContain(n);
    expect(line).toContain("AUCUNE action");
  });
});

describe("schéma des actions", () => {
  it("reste sous les limites de l'API (Claude 5.5 : 16 unions ou champs nullables, 24 champs facultatifs), sinon chaque message échoue", () => {
    let unions = 0;
    let optional = 0;
    const walk = (node: unknown): void => {
      if (!node || typeof node !== "object") return;
      const n = node as { anyOf?: unknown; type?: unknown; properties?: object; required?: string[] };
      if (n.anyOf || Array.isArray(n.type)) unions++;
      if (n.properties && !Array.isArray(n.properties)) optional += Object.keys(n.properties).length - (n.required?.length ?? 0);
      Object.values(node).forEach(walk);
    };
    walk(betaZodOutputFormat(Interpretation).schema);
    expect(unions).toBeGreaterThan(0);
    expect(unions).toBeLessThanOrEqual(16);
    expect(optional).toBeLessThanOrEqual(24);
  });
});
