import { describe, expect, it } from "vitest";
import { plainMentions } from "../lib/personMediaLogic";

describe("plainMentions", () => {
  it("retire les crochets des [[Noms]] et garde l'alias", () => {
    expect(plainMentions("Concert avec [[Noah]].")).toBe("Concert avec Noah.");
    expect(plainMentions("Ciné avec [[Léa Martin|Léa]] et [[Tom]]")).toBe("Ciné avec Léa et Tom");
    expect(plainMentions("Sans lien")).toBe("Sans lien");
  });
});
