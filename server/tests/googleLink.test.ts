import { describe, expect, it, vi } from "vitest";
import { consumeToken, hashToken, isExpired, issueToken, newToken, TOKEN_TTL_MS } from "@/lib/googleLink";

describe("jetons de connexion Google", () => {
  const now = Date.parse("2026-12-21T10:00:00Z");

  it("génère un jeton aléatoire, sûr dans une URL, différent à chaque fois", () => {
    const a = newToken(now);
    const b = newToken(now);
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 octets en base64url
    expect(a.token).not.toBe(b.token);
  });

  it("ne garde que le hachage SHA-256 du jeton", () => {
    const { token, hash } = newToken(now);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(hashToken(token));
    expect(hash).not.toContain(token);
    expect(hashToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("expire au bout de 10 minutes", () => {
    const { expiresAt } = newToken(now);
    expect(expiresAt - now).toBe(TOKEN_TTL_MS);
    expect(TOKEN_TTL_MS).toBe(600_000);
    expect(isExpired(expiresAt, now + 9 * 60_000)).toBe(false);
    expect(isExpired(expiresAt, now + 10 * 60_000)).toBe(true);
    expect(isExpired(new Date(expiresAt).toISOString(), now + 11 * 60_000)).toBe(true);
  });
});

// Base simulée : juste ce que googleLink.ts utilise (insert, delete filtré, select).
type Row = { token_hash: string; owner: string; purpose: string; expires_at: string };
const table: Row[] = [];
vi.mock("@/lib/db", () => ({
  unwrap: <T,>(res: { data: T }) => res.data,
  db: () => ({
    from: () => ({
      insert: (row: Row) => ({ select: async () => (table.push(row), { data: [row], error: null }) }),
      delete: () => {
        const filters: ((r: Row) => boolean)[] = [];
        const q = {
          eq: (k: keyof Row, v: string) => (filters.push((r) => r[k] === v), q),
          in: (k: keyof Row, v: string[]) => (filters.push((r) => v.includes(r[k])), q),
          lt: (k: keyof Row, v: string) => (filters.push((r) => r[k] < v), q),
          select: async () => {
            const gone = table.filter((r) => filters.every((f) => f(r)));
            for (const r of gone) table.splice(table.indexOf(r), 1);
            return { data: gone, error: null };
          },
        };
        return q;
      },
    }),
  }),
}));

describe("issueToken / consumeToken", () => {
  const now = Date.parse("2026-12-21T10:00:00Z");

  it("stocke le hachage, pas le jeton, et ne s'utilise qu'une fois", async () => {
    const { token } = await issueToken("u1", "link", now);
    expect(table.some((r) => r.token_hash === token)).toBe(false);
    expect(await consumeToken(token, ["link"], now + 60_000)).toEqual({ userId: "u1", purpose: "link" });
    expect(await consumeToken(token, ["link"], now + 60_000)).toBeNull();
  });

  it("refuse un jeton expiré ou d'un autre usage", async () => {
    const late = await issueToken("u1", "link", now);
    expect(await consumeToken(late.token, ["link"], now + TOKEN_TTL_MS + 1)).toBeNull();
    const state = await issueToken("u2", "app", now);
    expect(await consumeToken(state.token, ["link"], now)).toBeNull();
    expect(await consumeToken("inconnu", ["link", "web", "app"], now)).toBeNull();
  });
});
