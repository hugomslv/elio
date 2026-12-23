import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type FakeDb } from "./helpers/fakeDb";

// Routes photos / souvenirs / liens / idées (ELIO-27) sur une base et un Storage simulés.
const USER = "aaaaaaaa-0000-4000-8000-000000000001";
const OTHER = "bbbbbbbb-0000-4000-8000-000000000002";
const LEA = "11111111-0000-4000-8000-000000000001";
const TOM = "22222222-0000-4000-8000-000000000002"; // fiche d'un autre compte

type Obj = { size: number; contentType: string; bytes?: number[] };
const state = vi.hoisted(() => ({ db: null as unknown as FakeDb, objects: new Map<string, Obj>(), signedUploads: [] as string[], listFails: false }));

const JPEG = [0xff, 0xd8, 0xff, 0xe0];

/** Storage simulé : URL signées, info, lecture, suppression. */
const storage = {
  from: (bucket: string) => ({
    createSignedUploadUrl: async (path: string) => {
      state.signedUploads.push(`${bucket}:${path}`);
      return { data: { signedUrl: `https://sb/upload/${path}?token=t`, token: "t", path }, error: null };
    },
    createSignedUrls: async (paths: string[], ttl: number) => ({
      data: paths.map((path) => (state.objects.has(path) ? { path, signedUrl: `https://sb/read/${path}?ttl=${ttl}`, error: null } : { path, signedUrl: "", error: "not found" })),
      error: null,
    }),
    info: async (path: string) => {
      const o = state.objects.get(path);
      return o ? { data: o, error: null } : { data: null, error: { message: "not found" } };
    },
    download: async (path: string) => {
      const o = state.objects.get(path);
      return o ? { data: new Blob([new Uint8Array(o.bytes ?? JPEG)]), error: null } : { data: null, error: { message: "not found" } };
    },
    list: async (prefix: string) => {
      if (state.listFails) return { data: null, error: { message: "Storage en panne" } };
      const names = [...state.objects.keys()].filter((p) => p.startsWith(`${prefix}/`)).map((p) => p.slice(prefix.length + 1));
      return { data: names.map((name) => ({ name, id: name })), error: null };
    },
    remove: async (paths: string[]) => {
      for (const p of paths) state.objects.delete(p);
      return { data: [], error: null };
    },
  }),
};

vi.mock("@/lib/db", () => ({
  db: () => ({ ...(state.db.client as object), storage }),
  unwrap: <T,>(res: { data: T; error: { message: string } | null }) => {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  },
}));
vi.mock("@/lib/session", () => ({ requireUser: async () => USER, Unauthorized: class extends Error {} }));
vi.mock("@/lib/orchestrator", () => ({ loadCtx: async (userId: string) => ({ userId }) }));
// L'aperçu des liens ne sort jamais sur le réseau : safeFetch renvoie une page simulée.
const net = vi.hoisted(() => ({ safeFetch: vi.fn() }));
vi.mock("@/lib/safeFetch", () => net);

const photos = await import("@/app/api/people/[id]/photos/route");
const photo = await import("@/app/api/people/[id]/photos/[photoId]/route");
const memories = await import("@/app/api/people/[id]/memories/route");
const memory = await import("@/app/api/people/[id]/memories/[memoryId]/route");
const links = await import("@/app/api/people/[id]/links/route");
const link = await import("@/app/api/people/[id]/links/[linkId]/route");
const person = await import("@/app/api/people/[id]/route");
const list = await import("@/app/api/people/route");

const req = (path: string, method = "GET", body?: unknown) =>
  new Request(`http://localhost/api/people/${path}`, {
    method,
    ...(body !== undefined ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}),
  });
const call = async (handler: (r: Request) => Promise<Response>, path: string, method = "GET", body?: unknown) => {
  const res = await handler(req(path, method, body));
  return { status: res.status, body: await res.json() };
};

/** Simule l'envoi du JPEG par l'app sur l'URL signée. */
const upload = (path: string, obj: Obj = { size: 300_000, contentType: "image/jpeg" }) => state.objects.set(path, obj);

beforeEach(() => {
  state.objects.clear();
  state.listFails = false;
  state.signedUploads.length = 0;
  net.safeFetch.mockReset();
  state.db = fakeDb({
    people: [
      { id: LEA, owner: USER, name: "Léa", gift_ideas: ["Livre de cuisine"] },
      { id: TOM, owner: OTHER, name: "Tom", gift_ideas: [] },
    ],
  });
});

describe("photos", () => {
  it("envoi : URL signée vers <owner>/<person>/<uuid>.jpg, puis confirmation", async () => {
    const start = await call(photos.POST, `${LEA}/photos`, "POST", { kind: "gallery" });
    expect(start.status).toBe(200);
    expect(start.body.path).toBe(`${USER}/${LEA}/${start.body.photoId}.jpg`);
    expect(state.signedUploads).toEqual([`people:${start.body.path}`]);

    // Pas encore confirmée : invisible.
    expect((await call(photos.GET, `${LEA}/photos`)).body).toEqual({ avatar: null, gallery: [] });
    // Confirmée avant l'envoi : refusée.
    expect((await call(photo.POST, `${LEA}/photos/${start.body.photoId}`, "POST")).status).toBe(400);

    upload(start.body.path);
    const done = await call(photo.POST, `${LEA}/photos/${start.body.photoId}`, "POST");
    expect(done.status).toBe(200);
    expect(done.body.url).toBe(`https://sb/read/${start.body.path}?ttl=3600`);
    const list = await call(photos.GET, `${LEA}/photos`);
    expect(list.body.gallery.map((p: { id: string }) => p.id)).toEqual([start.body.photoId]);
  });

  it("une photo trop lourde ou pas en JPEG est refusée et supprimée de Storage", async () => {
    const start = await call(photos.POST, `${LEA}/photos`, "POST", { kind: "gallery" });
    upload(start.body.path, { size: 6 * 1024 * 1024, contentType: "image/jpeg" });
    expect((await call(photo.POST, `${LEA}/photos/${start.body.photoId}`, "POST")).status).toBe(400);
    expect(state.objects.has(start.body.path)).toBe(false);
    expect(state.db.tables.person_photos).toEqual([]);
  });

  it("type déclaré absent, objet vide ou faux JPEG : refusé et supprimé", async () => {
    for (const obj of [
      { size: 300_000, contentType: "" },
      { size: 0, contentType: "image/jpeg" },
      { size: 300_000, contentType: "image/jpeg", bytes: [0x3c, 0x73, 0x76, 0x67] }, // « <svg » déguisé en JPEG
    ]) {
      const start = await call(photos.POST, `${LEA}/photos`, "POST", { kind: "gallery" });
      upload(start.body.path, obj);
      expect((await call(photo.POST, `${LEA}/photos/${start.body.photoId}`, "POST")).status).toBe(400);
      expect(state.objects.has(start.body.path)).toBe(false);
    }
    expect(state.db.tables.person_photos).toEqual([]);
  });

  it("nouvelle photo de profil : l'ancienne est supprimée (objet compris)", async () => {
    const first = await call(photos.POST, `${LEA}/photos`, "POST", { kind: "avatar" });
    upload(first.body.path);
    await call(photo.POST, `${LEA}/photos/${first.body.photoId}`, "POST");
    const second = await call(photos.POST, `${LEA}/photos`, "POST", { kind: "avatar" });
    upload(second.body.path);
    await call(photo.POST, `${LEA}/photos/${second.body.photoId}`, "POST");

    expect(state.objects.has(first.body.path)).toBe(false);
    const list = await call(photos.GET, `${LEA}/photos`);
    expect(list.body.avatar.id).toBe(second.body.photoId);
  });

  it("suppression : ligne et objet Storage", async () => {
    const start = await call(photos.POST, `${LEA}/photos`, "POST", { kind: "gallery" });
    upload(start.body.path);
    await call(photo.POST, `${LEA}/photos/${start.body.photoId}`, "POST");
    expect((await call(photo.DELETE, `${LEA}/photos/${start.body.photoId}`, "DELETE")).status).toBe(200);
    expect(state.objects.size).toBe(0);
    expect(state.db.tables.person_photos).toEqual([]);
    expect((await call(photo.DELETE, `${LEA}/photos/${start.body.photoId}`, "DELETE")).status).toBe(404);
  });

  it("fiche d'un autre compte : 404 partout, aucune URL signée", async () => {
    expect((await call(photos.POST, `${TOM}/photos`, "POST", { kind: "avatar" })).status).toBe(404);
    expect((await call(photos.GET, `${TOM}/photos`)).status).toBe(404);
    expect(state.signedUploads).toEqual([]);
  });

  it("photo d'un souvenir d'une autre fiche : refusée", async () => {
    state.db.tables.person_memories = [{ id: "33333333-0000-4000-8000-000000000003", owner: OTHER, person_id: TOM, text: "x" }];
    const res = await call(photos.POST, `${LEA}/photos`, "POST", { kind: "gallery", memoryId: "33333333-0000-4000-8000-000000000003" });
    expect(res.status).toBe(400);
  });

  it("corps invalide : 400", async () => {
    expect((await call(photos.POST, `${LEA}/photos`, "POST", { kind: "video" })).status).toBe(400);
  });
});

describe("souvenirs", () => {
  it("ajout, liste du plus récent au plus ancien avec photos, suppression avec les photos", async () => {
    const a = await call(memories.POST, `${LEA}/memories`, "POST", { text: "Concert de Stromae", date: "2026-06-12" });
    const b = await call(memories.POST, `${LEA}/memories`, "POST", { text: "Raclette chez elle", date: "2026-12-01" });
    expect(a.status).toBe(200);

    const start = await call(photos.POST, `${LEA}/photos`, "POST", { kind: "gallery", memoryId: a.body.id });
    upload(start.body.path);
    await call(photo.POST, `${LEA}/photos/${start.body.photoId}`, "POST");

    const list = await call(memories.GET, `${LEA}/memories`);
    expect(list.body.map((m: { text: string }) => m.text)).toEqual(["Raclette chez elle", "Concert de Stromae"]);
    expect(list.body[1].photos).toHaveLength(1);
    expect(list.body[0].photos).toHaveLength(0);

    expect((await call(memory.DELETE, `${LEA}/memories/${a.body.id}`, "DELETE")).status).toBe(200);
    expect(state.objects.size).toBe(0);
    expect((await call(memories.GET, `${LEA}/memories`)).body.map((m: { id: string }) => m.id)).toEqual([b.body.id]);
  });

  it("validation et owner", async () => {
    expect((await call(memories.POST, `${LEA}/memories`, "POST", { text: "" })).status).toBe(400);
    expect((await call(memories.POST, `${TOM}/memories`, "POST", { text: "x" })).status).toBe(404);
    expect((await call(memories.GET, `${TOM}/memories`)).status).toBe(404);
    state.db.tables.person_memories = [{ id: "33333333-0000-4000-8000-000000000003", owner: OTHER, person_id: TOM, text: "x" }];
    expect((await call(memory.DELETE, `${TOM}/memories/33333333-0000-4000-8000-000000000003`, "DELETE")).status).toBe(404);
    expect(state.db.tables.person_memories).toHaveLength(1);
  });
});

describe("liens", () => {
  it("ajout avec aperçu, type reconnu ; le même lien n'est gardé qu'une fois", async () => {
    net.safeFetch.mockImplementation(async () =>
      Response.json({ title: "Pâtes au citron", thumbnail_url: "https://p16.tiktokcdn.com/a.jpg", provider_name: "TikTok" }),
    );
    const res = await call(links.POST, `${LEA}/links`, "POST", { url: "https://www.tiktok.com/@chef/video/1", note: "à cuisiner" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ kind: "tiktok", title: "Pâtes au citron", image: "https://p16.tiktokcdn.com/a.jpg", note: "à cuisiner" });
    await call(links.POST, `${LEA}/links`, "POST", { url: "https://www.tiktok.com/@chef/video/1" });
    const list = await call(links.GET, `${LEA}/links`);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].note).toBe("à cuisiner");

    expect((await call(link.DELETE, `${LEA}/links/${res.body.id}`, "DELETE")).status).toBe(200);
    expect((await call(links.GET, `${LEA}/links`)).body).toEqual([]);
  });

  it("aperçu impossible : le lien est quand même gardé", async () => {
    net.safeFetch.mockRejectedValue(new Error("hors ligne"));
    const res = await call(links.POST, `${LEA}/links`, "POST", { url: "exemple.ch/idee" });
    expect(res.body).toMatchObject({ url: "https://exemple.ch/idee", kind: "other", title: null, siteName: "exemple.ch" });
  });

  it("refuse ce qui n'est pas une adresse web, et la fiche d'un autre", async () => {
    expect((await call(links.POST, `${LEA}/links`, "POST", { url: "javascript:alert(1)" })).status).toBe(400);
    expect((await call(links.POST, `${TOM}/links`, "POST", { url: "https://exemple.ch" })).status).toBe(404);
    expect(net.safeFetch).not.toHaveBeenCalled();
  });
});

describe("idées", () => {
  it("remplace la liste (sans doublon), seulement sur ses fiches", async () => {
    const res = await call(person.PATCH, LEA, "PATCH", { ideas: ["Resto thaï", "resto thaï", "Escape game"] });
    expect(res.body).toEqual({ gift_ideas: ["Resto thaï", "Escape game"] });
    expect((await call(person.PATCH, TOM, "PATCH", { ideas: ["x"] })).status).toBe(404);
    expect(state.db.tables.people.find((p) => p.id === TOM)?.gift_ideas).toEqual([]);
    expect((await call(person.PATCH, LEA, "PATCH", { ideas: "x" })).status).toBe(400);
  });
});

describe("relation pour moi (ELIO-49)", () => {
  const relationOf = (id: string) => state.db.tables.people.find((p) => p.id === id)?.relation_to_me;

  it("PATCH enregistre la forme courte, efface avec du vide, seulement sur ses fiches", async () => {
    expect((await call(person.PATCH, LEA, "PATCH", { relationToMe: "  ma sœur " })).body).toEqual({ relationToMe: "Sœur" });
    expect(relationOf(LEA)).toBe("Sœur");
    expect((await call(person.PATCH, LEA, "PATCH", { relationToMe: "" })).body).toEqual({ relationToMe: null });
    expect(relationOf(LEA)).toBeNull();
    expect((await call(person.PATCH, TOM, "PATCH", { relationToMe: "Ami" })).status).toBe(404);
    expect(relationOf(TOM)).toBeUndefined();
  });

  it("PATCH refuse une relation trop longue, un mauvais type ou un corps vide", async () => {
    expect((await call(person.PATCH, LEA, "PATCH", { relationToMe: "x".repeat(41) })).status).toBe(400);
    expect((await call(person.PATCH, LEA, "PATCH", { relationToMe: 3 })).status).toBe(400);
    expect((await call(person.PATCH, LEA, "PATCH", {})).status).toBe(400);
    expect(relationOf(LEA)).toBeUndefined();
  });

  it("GET renvoie relationToMe, null sur une base sans la colonne", async () => {
    await call(person.PATCH, LEA, "PATCH", { relationToMe: "Amie" });
    const all = await list.GET(new Request("http://localhost/api/people"));
    const rows = (await all.json()) as Record<string, unknown>[];
    expect(rows).toEqual([expect.objectContaining({ name: "Léa", relationToMe: "Amie" })]);
    expect(rows[0]).not.toHaveProperty("relation_to_me");
    delete state.db.tables.people[0].relation_to_me;
    expect(((await (await list.GET(new Request("http://localhost/api/people"))).json()) as Record<string, unknown>[])[0].relationToMe).toBeNull();
  });
});

describe("compléter une fiche à la main", () => {
  it("change seulement les champs donnés, jamais la fiche d'un autre", async () => {
    const before = { ...state.db.tables.people.find((p) => p.id === LEA) };
    expect((await call(person.PATCH, LEA, "PATCH", { birthday: "03-12", facts: [" Vit à Bulle ", "Vit à Bulle"] })).status).toBe(200);
    const after = state.db.tables.people.find((p) => p.id === LEA)!;
    expect(after).toMatchObject({ name: before.name, birthday: "03-12", facts: ["Vit à Bulle"] });
    expect(after.interests).toEqual(before.interests);
    expect((await call(person.PATCH, LEA, "PATCH", { birthday: null, grp: "" })).status).toBe(200);
    expect(state.db.tables.people.find((p) => p.id === LEA)).toMatchObject({ birthday: null, grp: null });
    expect((await call(person.PATCH, TOM, "PATCH", { grp: "Ami" })).status).toBe(404);
  });

  it("refuse une date qui n'existe pas", async () => {
    for (const birthday of ["02-30", "2027-02-29", "12.03", "13-01"]) expect((await call(person.PATCH, LEA, "PATCH", { birthday })).status).toBe(400);
    expect((await call(person.PATCH, LEA, "PATCH", { birthday: "02-29" })).status).toBe(200);
  });
});

describe("suppression d'une fiche", () => {
  const links = () => [
    { id: "k1", owner: USER, from_type: "note", from_id: "n1", to_type: "person", to_id: LEA },
    { id: "k2", owner: USER, from_type: "person", from_id: LEA, to_type: "note", to_id: "n1" },
    { id: "k3", owner: USER, from_type: "note", from_id: "n1", to_type: "note", to_id: "n2" },
  ];

  it("efface les fichiers du dossier (même jamais confirmés), les liens et la fiche, et rien d'autre", async () => {
    upload(`${USER}/${LEA}/a.jpg`);
    upload(`${USER}/${LEA}/jamais-confirmee.jpg`);
    upload(`${OTHER}/${TOM}/b.jpg`);
    state.db.tables.links = links();
    expect(await call(person.DELETE, LEA, "DELETE")).toEqual({ status: 200, body: { ok: true } });
    expect([...state.objects.keys()]).toEqual([`${OTHER}/${TOM}/b.jpg`]);
    expect(state.db.tables.links.map((l) => l.id)).toEqual(["k3"]);
    expect(state.db.tables.people.map((p) => p.id)).toEqual([TOM]);
    expect((await call(person.DELETE, LEA, "DELETE")).status).toBe(404);
  });

  it("refuse la fiche d'un autre compte et un identifiant invalide", async () => {
    upload(`${OTHER}/${TOM}/b.jpg`);
    expect((await call(person.DELETE, TOM, "DELETE")).status).toBe(404);
    expect((await call(person.DELETE, "pas-un-uuid", "DELETE")).status).toBe(404);
    expect(state.db.tables.people).toHaveLength(2);
    expect(state.objects.size).toBe(1);
  });

  it("Storage en panne : la fiche reste, on peut réessayer", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    state.listFails = true;
    expect((await call(person.DELETE, LEA, "DELETE")).status).toBe(500);
    expect(state.db.tables.people).toHaveLength(2);
    quiet.mockRestore();
  });
});
