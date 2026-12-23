import { describe, expect, it, vi } from "vitest";
import { fakeDb, type FakeDb } from "./helpers/fakeDb";

const state = vi.hoisted(() => ({ db: null as unknown as FakeDb }));
vi.mock("@/lib/db", async (orig) => ({
  ...(await orig<typeof import("@/lib/db")>()),
  db: () => state.db.client,
}));

const { ABANDONED_NOTE_MS, dropAbandonedNotes } = await import("@/lib/notes");

const NOW = Date.parse("2026-12-23T12:00:00Z");
const old = new Date(NOW - ABANDONED_NOTE_MS - 60_000).toISOString();
const recent = new Date(NOW - 60_000).toISOString();
const ctx = { userId: "u1" } as never;
const note = (id: string, patch: Record<string, unknown> = {}) => ({ id, owner: "u1", title: null, text: "", tags: [], updated_at: old, ...patch });

describe("dropAbandonedNotes (ELIO-16)", () => {
  it("supprime seulement les notes vides et anciennes de l'utilisateur", async () => {
    state.db = fakeDb({
      notes: [
        note("vide"),
        note("recente", { updated_at: recent }),
        note("titre", { title: "Courses" }),
        note("texte", { text: "lait" }),
        note("tags", { tags: ["perso"] }),
        note("autre", { owner: "u2" }),
      ],
      links: [{ id: "l1", owner: "u1", from_type: "note", from_id: "texte", to_type: "note", to_id: "vide" }],
    });
    expect(await dropAbandonedNotes(ctx, NOW)).toEqual(["vide"]);
    expect(state.db.tables.notes.map((n) => n.id)).toEqual(["recente", "titre", "texte", "tags", "autre"]);
    expect(state.db.tables.links).toEqual([]);
  });

  it("ne fait rien sans note abandonnée", async () => {
    state.db = fakeDb({ notes: [note("texte", { text: "lait" })] });
    expect(await dropAbandonedNotes(ctx, NOW)).toEqual([]);
    expect(state.db.tables.notes).toHaveLength(1);
  });
});
