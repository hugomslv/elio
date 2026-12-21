import { beforeEach, describe, expect, it, vi } from "vitest";

// verifyMcpToken : recherche par hachage, refus des jetons inconnus ou expirés, sans base réelle.
let row: { id: string; owner: string; last_used_at: string | null; expires_at: string } | null = null;
const updates: unknown[] = [];
const hashes: string[] = [];

vi.mock("@/lib/db", () => {
  const chain = {
    select: () => chain,
    eq: (col: string, v: string) => {
      if (col === "token_hash") hashes.push(v);
      return chain;
    },
    maybeSingle: async () => ({ data: row, error: null }),
    update: (v: unknown) => {
      updates.push(v);
      return chain;
    },
    then: (resolve: (v: unknown) => void) => resolve({ data: null, error: null }),
  };
  return { db: () => ({ from: () => chain }), unwrap: (r: { data: unknown; error: unknown }) => r.data };
});

const { verifyMcpToken, newMcpToken } = await import("@/lib/mcpTokens");
const NOW = Date.parse("2026-12-21T12:00:00Z");

beforeEach(() => {
  updates.length = 0;
  hashes.length = 0;
});

describe("verifyMcpToken", () => {
  it("cherche par hachage, jamais par la valeur en clair", async () => {
    const { token, hash } = newMcpToken();
    row = null;
    expect(await verifyMcpToken(token, NOW)).toBeNull();
    expect(hashes).toEqual([hash]);
    expect(hashes[0]).not.toContain(token);
  });

  it("accepte un jeton valide et note la dernière utilisation", async () => {
    row = { id: "t1", owner: "u1", last_used_at: null, expires_at: "2027-03-01T00:00:00Z" };
    expect(await verifyMcpToken("elio_mcp_x", NOW)).toEqual({ userId: "u1", tokenId: "t1" });
    expect(updates).toHaveLength(1);
  });

  it("refuse un jeton expiré", async () => {
    row = { id: "t1", owner: "u1", last_used_at: null, expires_at: "2026-12-21T11:59:59Z" };
    expect(await verifyMcpToken("elio_mcp_x", NOW)).toBeNull();
    expect(updates).toHaveLength(0);
  });
});
