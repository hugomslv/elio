// Base Supabase simulée en mémoire, pour tester les routes et le tick des mails sans réseau.
// Couvre ce dont lib/mail.ts a besoin : select/insert/upsert/update/delete et les filtres courants.

import { randomUUID } from "node:crypto";

type Row = Record<string, unknown>;
type Pred = (r: Row) => boolean;

export type FakeDb = {
  tables: Record<string, Row[]>;
  client: unknown;
};

/** Colonnes uniques par table (comme dans la migration), pour simuler l'erreur 23505. */
const UNIQUE: Record<string, string[][]> = {
  mail_sync: [["owner"]],
  mail_messages: [["owner", "gmail_id"]],
  parcels: [["owner", "dedupe_key"]],
  mail_drafts: [["mail_id"]],
  site_chat_visitors: [["day", "visitor"]],
};

const DEFAULTS: Record<string, Row> = {
  mail_sync: { email: null, history_id: null, locked_until: null, last_sync_at: null, last_error: null },
  mail_messages: { status: "pending", attempts: 0, important: false, received_at: null, summary: null, category: null },
  parcels: { status: "ordered", notified_eve_at: null, notified_day_at: null, received_at: null, expected_date: null },
  mail_drafts: { status: "pending", in_reply_to: null, refs: null, thread_id: null },
};

const cmp = (a: unknown, b: unknown) => (a === null || a === undefined ? null : String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0);

/** « col.op.valeur » d'un filtre .or() de PostgREST. */
function orPred(expr: string): Pred {
  const parts = expr.split(",").map((term) => {
    const [col, op, ...rest] = term.split(".");
    const value = rest.join(".").replace(/^"|"$/g, "");
    return (r: Row) => {
      if (op === "is" && value === "null") return (r[col] ?? null) === null;
      const c = cmp(r[col], value);
      if (c === null) return false;
      return op === "lt" ? c < 0 : op === "gt" ? c > 0 : op === "eq" ? c === 0 : false;
    };
  });
  return (r) => parts.some((p) => p(r));
}

export function fakeDb(initial: Record<string, Row[]> = {}): FakeDb {
  const tables: Record<string, Row[]> = initial;

  function from(table: string) {
    let action: "select" | "insert" | "upsert" | "update" | "delete" = "select";
    let payload: Row | Row[] | undefined;
    let upsertOpts: { onConflict?: string; ignoreDuplicates?: boolean } = {};
    let head = false;
    let order: { col: string; asc: boolean } | null = null;
    let limit = Infinity;
    let offset = 0;
    const preds: Pred[] = [];
    const rows = () => (tables[table] ??= []);
    const conflict = (item: Row, cols: string[]) => rows().find((r) => cols.every((c) => r[c] === item[c]));
    const fresh = (item: Row): Row => ({ id: randomUUID(), created_at: new Date().toISOString(), ...DEFAULTS[table], ...item });

    function run() {
      const match = (r: Row) => preds.every((p) => p(r));
      switch (action) {
        case "select": {
          let out = rows().filter(match);
          if (order) {
            const { col, asc } = order;
            out = [...out].sort((a, b) => (cmp(a[col], b[col]) ?? 0) * (asc ? 1 : -1));
          }
          // Comme Supabase : 1000 lignes au plus par requête.
          out = out.slice(offset, offset + Math.min(limit, 1000));
          return { data: head ? null : out.map((r) => ({ ...r })), count: out.length, error: null };
        }
        case "insert": {
          const list = Array.isArray(payload) ? payload : [payload!];
          for (const item of list) {
            if ((UNIQUE[table] ?? []).some((cols) => conflict(item, cols))) {
              return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } };
            }
          }
          const added = list.map(fresh);
          rows().push(...added);
          return { data: added.map((r) => ({ ...r })), error: null };
        }
        case "upsert": {
          const list = Array.isArray(payload) ? payload : [payload!];
          const cols = (upsertOpts.onConflict ?? "id").split(",");
          const out: Row[] = [];
          for (const item of list) {
            const found = conflict(item, cols);
            if (found) {
              if (!upsertOpts.ignoreDuplicates) out.push(Object.assign(found, item));
            } else {
              const added = fresh(item);
              rows().push(added);
              out.push(added);
            }
          }
          return { data: out.map((r) => ({ ...r })), error: null };
        }
        case "update": {
          const hit = rows().filter(match);
          for (const r of hit) Object.assign(r, payload);
          return { data: hit.map((r) => ({ ...r })), error: null };
        }
        case "delete": {
          const hit = rows().filter(match);
          tables[table] = rows().filter((r) => !match(r));
          return { data: hit, error: null };
        }
      }
    }

    const q = {
      select: (_cols?: string, opts?: { head?: boolean }) => ((head = !!opts?.head), q),
      insert: (p: Row | Row[]) => ((action = "insert"), (payload = p), q),
      upsert: (p: Row | Row[], o: typeof upsertOpts = {}) => ((action = "upsert"), (payload = p), (upsertOpts = o), q),
      update: (p: Row) => ((action = "update"), (payload = p), q),
      delete: () => ((action = "delete"), q),
      eq: (c: string, v: unknown) => (preds.push((r) => r[c] === v), q),
      neq: (c: string, v: unknown) => (preds.push((r) => r[c] !== v), q),
      in: (c: string, v: unknown[]) => (preds.push((r) => v.includes(r[c])), q),
      lt: (c: string, v: unknown) => (preds.push((r) => (cmp(r[c], v) ?? 1) < 0), q),
      lte: (c: string, v: unknown) => (preds.push((r) => (cmp(r[c], v) ?? 1) <= 0), q),
      gt: (c: string, v: unknown) => (preds.push((r) => (cmp(r[c], v) ?? -1) > 0), q),
      gte: (c: string, v: unknown) => (preds.push((r) => (cmp(r[c], v) ?? -1) >= 0), q),
      is: (c: string, v: unknown) => (preds.push((r) => (r[c] ?? null) === v), q),
      not: (c: string, op: string, v: unknown) => (op === "is" && preds.push((r) => (r[c] ?? null) !== v), q),
      or: (expr: string) => (preds.push(orPred(expr)), q),
      ilike: (c: string, v: string) => (preds.push((r) => String(r[c]).toLowerCase() === v.toLowerCase()), q),
      order: (col: string, o: { ascending?: boolean } = {}) => ((order = { col, asc: o.ascending !== false }), q),
      limit: (n: number) => ((limit = n), q),
      range: (from: number, to: number) => ((offset = from), (limit = to - from + 1), q),
      maybeSingle: () => Promise.resolve(run()).then((r) => ({ ...r, data: r.data?.[0] ?? null })),
      single: () => Promise.resolve(run()).then((r) => ({ ...r, data: r.data?.[0] ?? null })),
      then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, ko),
    };
    return q;
  }

  return {
    tables,
    client: {
      from,
      rpc: async () => ({ data: 0, error: null }),
      auth: { admin: { getUserById: async () => ({ data: { user: { email: "joe@example.com" } } }) } },
    },
  };
}
