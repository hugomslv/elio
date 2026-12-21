import { beforeEach, describe, expect, it, vi } from "vitest";

// Base en mémoire : juste ce que notes.ts utilise de l'API Supabase, avec le journal des colonnes lues.
type Row = Record<string, unknown> & { id?: string };
const tables: Record<string, Row[]> = {};
const reads: { table: string; cols: string }[] = [];
let seq = 0;

/** ilike : % et _ sont des jokers, sauf échappés par \. */
function likeToRegExp(pattern: string): RegExp {
  let re = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "\\") re += pattern[++i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    else if (c === "%") re += ".*";
    else if (c === "_") re += ".";
    else re += c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`, "is");
}

vi.mock("@/lib/db", () => {
  const pick = (r: Row, cols?: string) =>
    !cols || cols === "*" ? { ...r } : Object.fromEntries(cols.split(",").map((c) => [c.trim(), r[c.trim()]]));
  const query = (table: string, op: "select" | "delete" | "update" | "insert", payload?: unknown) => {
    const filters: ((r: Row) => boolean)[] = [];
    let cols: string | undefined;
    const run = () => {
      const rows = tables[table] ?? (tables[table] = []);
      if (op === "insert") {
        const added = (payload as Row[]).map((r) => ({ ...r, id: r.id ?? `${table}-${++seq}` }));
        rows.push(...added);
        return added.map((r) => pick(r, cols));
      }
      const hit = rows.filter((r) => filters.every((f) => f(r)));
      if (cols && op === "select") reads.push({ table, cols });
      if (op === "delete") for (const r of hit) rows.splice(rows.indexOf(r), 1);
      if (op === "update") for (const r of hit) Object.assign(r, payload);
      return hit.map((r) => pick(r, cols));
    };
    const q = {
      select: (c?: string) => ((cols = c ?? "*"), q),
      eq: (k: string, v: unknown) => (filters.push((r) => r[k] === v), q),
      neq: (k: string, v: unknown) => (filters.push((r) => r[k] !== v), q),
      in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), q),
      ilike: (k: string, p: string) => (filters.push((r) => likeToRegExp(p).test(String(r[k] ?? ""))), q),
      order: () => q,
      limit: () => q,
      single: async () => ({ data: run()[0], error: null }),
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: (ok: (v: unknown) => void) => ok({ data: run(), error: null }),
    };
    return q;
  };
  return {
    unwrap: <T,>(res: { data: T }) => res.data,
    db: () => ({
      from: (table: string) => ({
        select: (cols?: string) => query(table, "select").select(cols),
        insert: (rows: Row | Row[]) => query(table, "insert", Array.isArray(rows) ? rows : [rows]),
        update: (changes: object) => query(table, "update", changes),
        delete: () => query(table, "delete"),
        upsert: (row: Row) => query(table, "insert", [row]),
      }),
    }),
  };
});

const { createNote, graph, relinkPerson, updateNote } = await import("@/lib/notes");
const ctx = { userId: "u1" } as Parameters<typeof createNote>[0];

const addPerson = (name: string) => {
  const p = { id: `p-${name}`, owner: "u1", name, relations: [] };
  (tables.people ??= []).push(p);
  return p;
};
const linksFrom = (noteId: string) => (tables.links ?? []).filter((l) => l.from_id === noteId).map((l) => `${l.to_type}:${l.to_id}`);

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k];
  reads.length = 0;
});

describe("titre stocké", () => {
  it("createNote remplit le titre déduit quand aucun n'est donné", async () => {
    const note = await createNote(ctx, "## Révisions d'allemand\nchapitre 4");
    expect(note.title).toBe("Révisions d'allemand");
    expect((await createNote(ctx, "x", [], "Mon titre")).title).toBe("Mon titre");
    expect((await createNote(ctx, "")).title).toBeNull();
  });

  it("updateNote fait suivre un titre déduit, garde un titre choisi", async () => {
    const a = await createNote(ctx, "Courses\nlait");
    expect((await updateNote(ctx, a.id, { text: "Pharmacie\naspirine" }))?.title).toBe("Pharmacie");
    const b = await createNote(ctx, "Courses", [], "Samedi");
    expect((await updateNote(ctx, b.id, { text: "Pharmacie" }))?.title).toBe("Samedi");
    expect(await updateNote(ctx, "inconnue", { text: "x" })).toBeNull();
  });

  it("la résolution des liens et le graphe ne lisent pas le texte des notes", async () => {
    await createNote(ctx, "Examen\nchapitre 4");
    await createNote(ctx, "Voir [[Examen]]");
    reads.length = 0;
    const g = await graph(ctx);
    expect(g.nodes.map((n) => n.label).sort()).toEqual(["Examen", "Voir Examen"]);
    expect(g.edges).toHaveLength(1);
    expect(reads.filter((r) => r.table === "notes" && r.cols.includes("text"))).toEqual([]);
  });

  it("une ancienne note sans titre (base pas encore migrée) garde un libellé lisible", async () => {
    (tables.notes ??= []).push({ id: "old", owner: "u1", title: null, text: "Vieille note\n...", tags: [] });
    expect((await graph(ctx)).nodes.find((n) => n.id === "old")?.label).toBe("Vieille note");
  });
});

describe("relinkPerson", () => {
  it("relie les anciennes notes qui citent la nouvelle personne (prénom ou [[Nom]])", async () => {
    const byFirst = await createNote(ctx, "Café avec Léa demain");
    const byWiki = await createNote(ctx, "Cadeau pour [[Léa Rossi]] ?");
    const lower = await createNote(ctx, "la léa n'est pas un prénom ici");
    const other = await createNote(ctx, "Rien à voir");
    // [[Léa Rossi]] n'existait pas : une note vide a été créée pour le lien.
    expect(linksFrom(byWiki.id)).toHaveLength(1);
    expect(linksFrom(byWiki.id)[0]).toMatch(/^note:/);

    const lea = addPerson("Léa Rossi");
    expect(await relinkPerson(ctx, lea)).toBe(2);
    expect(linksFrom(byFirst.id)).toEqual([`person:${lea.id}`]);
    expect(linksFrom(byWiki.id)).toEqual([`person:${lea.id}`]);
    expect(linksFrom(lower.id)).toEqual([]);
    expect(linksFrom(other.id)).toEqual([]);
  });

  it("garde les autres liens de la note et n'en crée pas en double", async () => {
    const note = await createNote(ctx, "Révisions avec Tom et [[Plan]]");
    const tom = addPerson("Tom");
    expect(await relinkPerson(ctx, tom)).toBe(1);
    expect(await relinkPerson(ctx, tom)).toBe(1);
    const links = linksFrom(note.id);
    expect(links).toHaveLength(2);
    expect(links).toContain(`person:${tom.id}`);
    expect(tables.notes.filter((n) => n.title === "Plan")).toHaveLength(1);
  });

  it("échappe les jokers du prénom et ignore les prénoms trop courts", async () => {
    await createNote(ctx, "Rendez-vous chez Ana");
    expect(await relinkPerson(ctx, addPerson("A_a"))).toBe(0);
    expect(await relinkPerson(ctx, addPerson("J"))).toBe(0);
  });
});
