import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Base simulée : chaque requête enregistre table, action, filtres et charge utile.
type Op = { table: string; action: string; payload?: unknown; filters: [string, string, unknown][] };
const db = vi.hoisted(() => ({
  tokens: [] as { token: string; owner: string; last_used_at: string }[],
  tickets: [] as { id: string; token: string; owner: string; created_at: string }[],
  log: [] as Op[],
}));

function matches<T extends Record<string, unknown>>(row: T, filters: Op["filters"]): boolean {
  return filters.every(([kind, col, val]) => {
    const v = row[col] as string;
    if (kind === "eq") return v === val;
    if (kind === "lte") return v <= (val as string);
    if (kind === "in") return (val as string[]).includes(v);
    return true;
  });
}

function answer(op: Op) {
  db.log.push(op);
  if (op.table === "push_subscriptions") return { data: [], error: null }; // pas d'abonnement web
  const rows = (op.table === "expo_push_tokens" ? db.tokens : db.tickets) as Record<string, unknown>[];
  if (op.action === "select") {
    const limit = op.filters.find(([k]) => k === "limit")?.[2] as number | undefined;
    const found = rows.filter((r) => matches(r, op.filters));
    return { data: found.slice(0, limit ?? found.length), error: null };
  }
  if (op.action === "delete") {
    const gone = rows.filter((r) => matches(r, op.filters));
    if (op.table === "expo_push_tokens") db.tokens = db.tokens.filter((r) => !gone.includes(r));
    else db.tickets = db.tickets.filter((r) => !gone.includes(r));
    return { data: gone, error: null };
  }
  if (op.action === "insert") {
    db.tickets.push(...(op.payload as typeof db.tickets).map((t) => ({ ...t, created_at: new Date().toISOString() })));
    return { data: null, error: null };
  }
  return { data: [], error: null };
}

vi.mock("@/lib/db", () => {
  const query = (op: Op) => {
    const q: Record<string, unknown> = {
      then: (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(answer(op)).then(ok, ko),
      select: () => q,
      order: () => q,
      limit: (n: number) => (op.filters.push(["limit", "", n]), q),
    };
    for (const m of ["eq", "lte", "in"]) q[m] = (col: string, val: unknown) => (op.filters.push([m, col, val]), q);
    return q;
  };
  return {
    unwrap: <T,>(res: { data: T; error: { message: string } | null }) => {
      if (res.error) throw new Error(res.error.message);
      return res.data;
    },
    db: () => ({
      from: (table: string) => ({
        select: () => query({ table, action: "select", filters: [] }),
        insert: (payload: unknown) => query({ table, action: "insert", payload, filters: [] }),
        delete: () => query({ table, action: "delete", filters: [] }),
      }),
    }),
  };
});

const { checkReceipts, notify } = await import("@/lib/push");

const now = Date.parse("2026-12-21T08:00:00Z");
const ago = (min: number) => new Date(now - min * 60_000).toISOString();
const tok = (n: number) => `ExponentPushToken[t${n}]`;

const fetchMock = vi.fn();

describe("reçus Expo (ELIO-14)", () => {
  beforeEach(() => {
    db.tokens = [];
    db.tickets = [];
    db.log = [];
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => vi.unstubAllGlobals());

  it("mémorise les tickets acceptés à l'envoi", async () => {
    db.tokens = [{ token: tok(1), owner: "u1", last_used_at: ago(60) }];
    fetchMock.mockResolvedValueOnce(Response.json({ data: [{ status: "ok", id: "r1" }] }));
    expect(await notify("u1", "Bonjour", "Ta journée", "/")).toBe(1);
    expect(db.tickets).toMatchObject([{ id: "r1", token: tok(1), owner: "u1" }]);
  });

  it("ne lit que les tickets de plus de 15 min, supprime les appareils désinscrits et les tickets lus", async () => {
    db.tokens = [
      { token: tok(1), owner: "u1", last_used_at: ago(120) },
      { token: tok(2), owner: "u2", last_used_at: ago(120) },
    ];
    db.tickets = [
      { id: "a", token: tok(1), owner: "u1", created_at: ago(30) },
      { id: "b", token: tok(2), owner: "u2", created_at: ago(30) },
      { id: "c", token: tok(2), owner: "u2", created_at: ago(5) }, // trop récent
    ];
    fetchMock.mockResolvedValueOnce(
      Response.json({
        data: { a: { status: "ok" }, b: { status: "error", message: "gone", details: { error: "DeviceNotRegistered" } } },
      }),
    );

    expect(await checkReceipts(now)).toEqual({ checked: 2, pruned: 1 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://exp.host/--/api/v2/push/getReceipts");
    expect(JSON.parse(init.body)).toEqual({ ids: ["a", "b"] });
    expect(db.tokens.map((t) => t.token)).toEqual([tok(1)]);
    expect(db.tickets.map((t) => t.id)).toEqual(["c"]);
    // Suppression ciblée : propriétaire du ticket et jeton non reconfirmé depuis l'envoi.
    const del = db.log.find((o) => o.table === "expo_push_tokens" && o.action === "delete")!;
    expect(del.filters).toEqual([
      ["eq", "owner", "u2"],
      ["eq", "token", tok(2)],
      ["lte", "last_used_at", ago(30)],
    ]);
  });

  it("garde le jeton d'un appareil réinscrit depuis l'envoi", async () => {
    db.tokens = [{ token: tok(1), owner: "u1", last_used_at: ago(10) }];
    db.tickets = [{ id: "a", token: tok(1), owner: "u1", created_at: ago(30) }];
    fetchMock.mockResolvedValueOnce(
      Response.json({ data: { a: { status: "error", message: "gone", details: { error: "DeviceNotRegistered" } } } }),
    );
    expect(await checkReceipts(now)).toEqual({ checked: 1, pruned: 0 });
    expect(db.tokens).toHaveLength(1);
    expect(db.tickets).toEqual([]);
  });

  it("reçus pas encore prêts ou Expo en panne : les tickets restent pour le tick suivant", async () => {
    db.tickets = [{ id: "a", token: tok(1), owner: "u1", created_at: ago(30) }];
    fetchMock.mockResolvedValueOnce(Response.json({ data: {} }));
    expect(await checkReceipts(now)).toEqual({ checked: 0, pruned: 0 });
    fetchMock.mockResolvedValueOnce(Response.json({ errors: [{ code: "INTERNAL" }] }, { status: 500 }));
    expect(await checkReceipts(now)).toEqual({ checked: 0, pruned: 0 });
    expect(db.tickets).toHaveLength(1);
  });

  it("rien à lire : aucun appel à Expo", async () => {
    expect(await checkReceipts(now)).toEqual({ checked: 0, pruned: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
