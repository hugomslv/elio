import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { demoData, seedDemo } from "@/lib/demoSeed";
import { addDays, msToLocal } from "@/lib/time";
import { fakeDb, type FakeDb } from "./helpers/fakeDb";

const config = { email: "demo@exemple.ch", code: "40718263" };
const now = Date.parse("2027-02-10T09:00:00Z");
const today = "2027-02-10";

type User = { id: string; email: string; app_metadata: Record<string, unknown>; email_confirmed_at?: string; last_sign_in_at?: string };
let fake: FakeDb;
let users: User[];
let client: SupabaseClient;
const remove = vi.fn(async () => ({ error: null }));

beforeEach(() => {
  users = [];
  remove.mockClear();
  fake = fakeDb({
    tasks: [{ id: "t-autre", owner: "u-autre", title: "à quelqu'un d'autre" }],
    notes: [{ id: "n-autre", owner: "u-autre", title: "x", text: "x" }],
  });
  client = {
    from: (fake.client as { from: unknown }).from,
    storage: { from: () => ({ remove }) },
    auth: {
      admin: {
        listUsers: async () => ({ data: { users }, error: null }),
        createUser: vi.fn(async (u: { email: string; app_metadata: Record<string, unknown> }) => {
          const user = { id: "demo", email: u.email, app_metadata: u.app_metadata, email_confirmed_at: "x" };
          users.push(user);
          return { data: { user }, error: null };
        }),
        updateUserById: vi.fn(async (id: string, patch: { app_metadata: Record<string, unknown> }) => {
          Object.assign(users.find((u) => u.id === id)!, { app_metadata: patch.app_metadata });
          return { data: {}, error: null };
        }),
      },
    },
  } as unknown as SupabaseClient;
});

const counts = () => Object.fromEntries(Object.entries(fake.tables).map(([t, rows]) => [t, rows.filter((r) => r.owner === "demo").length]));

describe("remplissage du compte de démonstration", () => {
  it("crée le compte marqué, introduction faite, et le relance sans doublon ni reste", async () => {
    const written = await seedDemo(client, config, now);
    expect(users[0].app_metadata).toEqual({ elio_demo: true });
    expect(fake.tables.profiles).toHaveLength(1);
    expect(fake.tables.profiles[0]).toMatchObject({ user_id: "demo", first_name: "Inès", onboarded_at: expect.any(String) });
    const first = counts();
    expect(first).toMatchObject(written);

    fake.tables.tasks.push({ id: "reste", owner: "demo", title: "laissée par un examen" });
    (fake.tables.person_photos ??= []).push({ owner: "demo", path: "demo/p/1.jpg" });
    await seedDemo(client, config, now + 86_400_000);
    expect({ ...counts(), person_photos: 0, person_memories: 0 }).toEqual({ ...first, person_photos: 0, person_memories: 0 });
    expect(fake.tables.tasks.some((t) => t.id === "reste")).toBe(false);
    expect(remove).toHaveBeenCalledWith(["demo/p/1.jpg"]);
    // Les autres comptes n'ont pas bougé.
    expect(fake.tables.tasks.filter((t) => t.owner === "u-autre")).toHaveLength(1);
    expect(fake.tables.notes.filter((t) => t.owner === "u-autre")).toHaveLength(1);
  });

  it("refuse un compte qui appartient à quelqu'un, sans rien modifier", async () => {
    users = [{ id: "u-autre", email: "Demo@exemple.ch", app_metadata: {}, email_confirmed_at: "x" }];
    const before = JSON.stringify(fake.tables);
    await expect(seedDemo(client, config, now)).rejects.toThrow("déjà utilisé");
    expect(JSON.stringify(fake.tables)).toBe(before);
    expect(users[0].app_metadata).toEqual({});
  });

  it("reprend une adresse où un code a été demandé sans jamais être utilisé", async () => {
    users = [{ id: "demo", email: "demo@exemple.ch", app_metadata: {} }];
    await seedDemo(client, config, now);
    expect(users[0].app_metadata).toEqual({ elio_demo: true });
  });
});

describe("contenu", () => {
  const data = demoData("demo", today, now);
  const day = (iso: unknown) => msToLocal(Date.parse(iso as string)).date;

  it("suit la date du jour : 12 jours tenus plus aujourd'hui, une tâche faite seulement dans le passé", () => {
    const done = data.tasks.filter((t) => t.status === "done");
    expect(new Set(done.map((t) => day(t.done_at)))).toEqual(new Set(Array.from({ length: 13 }, (_, i) => addDays(today, -i))));
    expect(done.every((t) => Date.parse(t.done_at as string) <= now)).toBe(true);
    // Rien en retard à l'ouverture.
    expect(data.tasks.filter((t) => t.status === "todo" && t.scheduled_start && day(t.scheduled_start) < today)).toEqual([]);
    expect(data.elio_events.some((e) => e.task_id === null && day(e.starts_at) === today)).toBe(true);
  });

  it("anniversaires à venir, y compris autour du 29 février et du Nouvel An", () => {
    expect(data.people[0].birthday).toBe("2003-02-15");
    expect(demoData("demo", "2028-02-24", now).people[0].birthday).toBe("2004-02-28");
    expect(demoData("demo", "2026-12-29", now).people[0].birthday).toBe("2003-01-03");
  });

  it("chaque ligne d'une table a les mêmes colonnes (sinon Supabase met null à la place des valeurs par défaut)", () => {
    for (const rows of Object.values(data)) expect(new Set(rows.map((r) => Object.keys(r).sort().join())).size).toBe(1);
  });

  it("chaque lien mène à une fiche", () => {
    expect(data.links.length).toBeGreaterThan(0);
    expect(data.links.every((l) => data.people.some((p) => p.id === l.to_id))).toBe(true);
  });
});
