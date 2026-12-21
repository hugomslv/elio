import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { open, parseKey, seal, SecretKeyMissing } from "@/lib/calendars/secret";

const key = randomBytes(32);

describe("chiffrement des secrets d'agenda", () => {
  afterEach(() => {
    delete process.env.CALENDAR_SECRET_KEY;
  });

  it("chiffre et déchiffre, avec un IV différent à chaque fois", () => {
    const a = seal("abcd-efgh-ijkl-mnop", key);
    const b = seal("abcd-efgh-ijkl-mnop", key);
    expect(a).not.toBe(b);
    expect(a).not.toContain("abcd");
    expect(a.startsWith("v1.")).toBe(true);
    expect(open(a, key)).toBe("abcd-efgh-ijkl-mnop");
  });

  it("refuse une donnée modifiée ou une autre clé, sans citer le secret", () => {
    const sealed = seal("jeton-tres-secret", key);
    const [v, iv, tag, data] = sealed.split(".");
    const flipped = Buffer.from(data, "base64url");
    flipped[0] ^= 1;
    expect(() => open([v, iv, tag, flipped.toString("base64url")].join("."), key)).toThrow(/illisible/);
    expect(() => open(sealed, randomBytes(32))).toThrow(/illisible/);
    expect(() => open("n'importe quoi", key)).toThrow(/illisible/);
    try {
      open(sealed, randomBytes(32));
    } catch (err) {
      expect((err as Error).message).not.toContain("jeton-tres-secret");
    }
  });

  it("refuse un tag tronqué ou un IV d'une autre taille", () => {
    const [v, iv, tag, data] = seal("jeton", key).split(".");
    const shortTag = Buffer.from(tag, "base64url").subarray(0, 4).toString("base64url");
    expect(() => open([v, iv, shortTag, data].join("."), key)).toThrow(/illisible/);
    const longIv = randomBytes(16).toString("base64url");
    expect(() => open([v, longIv, tag, data].join("."), key)).toThrow(/illisible/);
  });

  it("lit la clé d'env en hexadécimal ou en base64, refuse une clé trop courte", () => {
    expect(parseKey(key.toString("hex"))?.equals(key)).toBe(true);
    expect(parseKey(key.toString("base64"))?.equals(key)).toBe(true);
    expect(parseKey("abcd")).toBeNull();
    expect(parseKey(undefined)).toBeNull();
    expect(() => seal("x")).toThrow(SecretKeyMissing);
    process.env.CALENDAR_SECRET_KEY = key.toString("hex");
    expect(open(seal("x"))).toBe("x");
  });
});
