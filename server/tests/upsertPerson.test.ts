import { beforeEach, describe, expect, it, vi } from "vitest";

// upsertPerson ne relie les anciennes notes qu'à la création d'une fiche, pas à chaque enrichissement.
const people: { id: string; owner: string; name: string; relations: { name: string; type: string }[] }[] = [];
const relinkPerson = vi.fn(async () => 0);

vi.mock("@/lib/notes", () => ({ relinkPerson, createNote: vi.fn(), notesLinkedTo: vi.fn(), escapeLike: (s: string) => s }));
vi.mock("@/lib/db", () => ({
  unwrap: <T,>(res: { data: T }) => res.data,
  getProfile: vi.fn(),
  db: () => ({
    from: () => ({
      select: () => {
        const q = {
          eq: () => q,
          ilike: (_: string, name: string) => ({ data: people.filter((p) => p.name.toLowerCase() === name.toLowerCase()), error: null }),
        };
        return q;
      },
      upsert: (row: { name: string }) => ({
        select: async () => {
          let p = people.find((x) => x.name === row.name);
          if (!p) people.push((p = { id: `p${people.length + 1}`, owner: "u1", relations: [], ...row }));
          else Object.assign(p, row);
          return { data: [p], error: null };
        },
      }),
    }),
  }),
}));

const { upsertPerson } = await import("@/lib/orchestrator");
const ctx = { userId: "u1" } as Parameters<typeof upsertPerson>[0];

describe("upsertPerson", () => {
  beforeEach(() => {
    people.length = 0;
    relinkPerson.mockClear();
  });

  it("relie les notes à la création, pas à l'enrichissement", async () => {
    await upsertPerson(ctx, { name: "Léa", facts: ["aime le ski"] });
    expect(relinkPerson).toHaveBeenCalledTimes(1);
    expect(relinkPerson).toHaveBeenCalledWith(ctx, expect.objectContaining({ id: "p1", name: "Léa" }));
    await upsertPerson(ctx, { name: "léa", facts: ["joue du piano"] });
    expect(relinkPerson).toHaveBeenCalledTimes(1);
  });

  it("la fiche miroir créée par une relation est reliée aussi", async () => {
    await upsertPerson(ctx, { name: "Tom", relations: [{ name: "Léa", type: "ami de" }] });
    expect(relinkPerson.mock.calls.map((c) => (c as unknown as [unknown, { name: string }])[1].name)).toEqual(["Tom", "Léa"]);
  });
});
