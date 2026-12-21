import { describe, expect, it } from "vitest";
import { cronSecretMatches } from "@/lib/cronSecret";

describe("cronSecretMatches", () => {
  it("accepte exactement « Bearer <secret> »", () => {
    expect(cronSecretMatches("Bearer s3cret", "s3cret")).toBe(true);
  });

  it("refuse un autre secret, même préfixe ou longueur différente", () => {
    expect(cronSecretMatches("Bearer s3cre", "s3cret")).toBe(false);
    expect(cronSecretMatches("Bearer s3cretX", "s3cret")).toBe(false);
    expect(cronSecretMatches("Bearer S3CRET", "s3cret")).toBe(false);
    expect(cronSecretMatches("s3cret", "s3cret")).toBe(false);
    expect(cronSecretMatches("bearer s3cret", "s3cret")).toBe(false);
  });

  it("refuse tout si le secret n'est pas configuré ou l'en-tête absent", () => {
    expect(cronSecretMatches("Bearer ", "")).toBe(false);
    expect(cronSecretMatches("Bearer undefined", undefined)).toBe(false);
    expect(cronSecretMatches(null, "s3cret")).toBe(false);
  });
});
