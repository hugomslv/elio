import { describe, expect, it, vi } from "vitest";

// Base factice : toute requête est chaînable et ne trouve rien (data null pour un seul élément, [] sinon).
vi.mock("@/lib/db", () => {
  const query = (): unknown =>
    new Proxy(
      {},
      {
        get(_, prop) {
          if (prop === "then") return (ok: (v: unknown) => void) => ok({ data: [], error: null });
          if (prop === "maybeSingle") return () => Promise.resolve({ data: null, error: null });
          return () => query();
        },
      },
    );
  return { db: () => ({ from: () => query() }), unwrap: (r: { data: unknown }) => r.data };
});
vi.mock("@/lib/session", () => ({ requireUser: async () => ({ id: "u1" }), Unauthorized: class extends Error {} }));
vi.mock("@/lib/orchestrator", () => ({ loadCtx: async () => ({ userId: "u1" }) }));

const { idFromUrl, readNotePatch } = await import("@/lib/notes");
const noteRoute = await import("@/app/api/notes/[id]/route");
const notesRoute = await import("@/app/api/notes/route");
const personRoute = await import("@/app/api/people/[id]/route");

const ID = "0b9d6a4e-3f7a-4c1e-9a52-2d6f0e8b7c11";
const req = (path: string, init?: RequestInit) => new Request(`http://localhost${path}`, init);
const json = (body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json" } });

describe("idFromUrl", () => {
  it("lit l'uuid en fin d'URL", () => {
    expect(idFromUrl(req(`/api/notes/${ID}`))).toBe(ID);
    expect(idFromUrl(req(`/api/notes/${ID}/`))).toBe(ID);
  });
  it("renvoie null pour un identifiant qui n'est pas un uuid", () => {
    expect(idFromUrl(req("/api/notes/abc"))).toBeNull();
    expect(idFromUrl(req("/api/notes/%27%20or%201=1"))).toBeNull();
  });
});

describe("readNotePatch", () => {
  it("accepte un corps valide", async () => {
    expect(await readNotePatch(req("/", json({ text: "Salut", title: null, tags: ["perso"] })))).toEqual({ text: "Salut", title: null, tags: ["perso"] });
  });
  it("refuse un JSON cassé ou des types faux", async () => {
    expect(await readNotePatch(req("/", { method: "POST", body: "{pas du json" }))).toBeNull();
    expect(await readNotePatch(req("/", json({ text: 42 })))).toBeNull();
    expect(await readNotePatch(req("/", json({ tags: "perso" })))).toBeNull();
  });
});

describe("routes notes et personnes", () => {
  it("note introuvable : 404 en lecture, modification et suppression", async () => {
    for (const [handler, init] of [
      [noteRoute.GET, undefined],
      [noteRoute.PATCH, json({ text: "x" }, "PATCH")],
      [noteRoute.DELETE, { method: "DELETE" }],
    ] as const) {
      const res = await handler(req(`/api/notes/${ID}`, init));
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: "note introuvable" });
    }
  });
  it("identifiant mal formé : 404 aussi", async () => {
    expect((await noteRoute.GET(req("/api/notes/pas-un-id"))).status).toBe(404);
  });
  it("personne introuvable : 404", async () => {
    const res = await personRoute.GET(req(`/api/people/${ID}`));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "personne introuvable" });
  });
  it("corps invalide : 400", async () => {
    expect((await notesRoute.POST(req("/api/notes", json({ text: ["x"] })))).status).toBe(400);
    expect((await noteRoute.PATCH(req(`/api/notes/${ID}`, json({ title: 3 }, "PATCH")))).status).toBe(400);
  });
});
