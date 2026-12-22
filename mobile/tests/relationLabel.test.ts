import { describe, expect, it } from "vitest";
import { relationLabel, relationParts } from "../lib/relationLabel";

describe("relationLabel", () => {
  it("met le nom après la préposition", () => {
    expect(relationLabel("sœur de", "Noah")).toBe("sœur de Noah");
    expect(relationLabel("en couple avec", "Théo")).toBe("en couple avec Théo");
    expect(relationParts("frère de", "Tom")).toEqual({ before: "frère de ", name: "Tom", after: "" });
  });
  it("élide « de » devant une voyelle ou un h", () => {
    expect(relationLabel("ami de", "Anna")).toBe("ami d’Anna");
    expect(relationLabel("cousine de", "Hugo")).toBe("cousine d’Hugo");
  });
  it("garde l'ancien format sans préposition, et le nom seul sans type", () => {
    expect(relationLabel("collègue", "Sam")).toBe("Sam · collègue");
    expect(relationLabel("", "Sam")).toBe("Sam");
    expect(relationLabel(null, "Sam")).toBe("Sam");
  });
});
