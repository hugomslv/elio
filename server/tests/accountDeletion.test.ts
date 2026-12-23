import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteAccount, type DeletionDeps } from "@/lib/accountDeletion";
import { listTree, REMOVE_BATCH } from "@/lib/peopleMedia-core";
import type { Profile } from "@/lib/db";
import { sealGoogleToken } from "@/lib/googleToken";

const key = randomBytes(32);

const profile = (over: Partial<Profile> = {}): Profile =>
  ({
    user_id: "u1",
    google_refresh_token: sealGoogleToken("1//google", key),
    stripe_customer_id: "cus_1",
    stripe_subscription_id: "sub_1",
    ...over,
  }) as Profile;

/** Faux services : on note l'ordre des appels et on peut faire échouer une étape une fois. */
function world(opts: { profile?: Profile | null; photos?: number; failOnce?: keyof DeletionDeps } = {}) {
  const calls: string[] = [];
  let failing = opts.failOnce;
  let photos = Array.from({ length: opts.photos ?? 3 }, (_, i) => `u1/p1/${i}.jpg`);
  let authUser = true;
  const step =
    <A extends unknown[], R>(name: keyof DeletionDeps, run: (...args: A) => R) =>
    async (...args: A): Promise<Awaited<R>> => {
      calls.push(name);
      if (failing === name) {
        failing = undefined;
        throw new Error(`${name} en panne`);
      }
      return await run(...args);
    };
  const deps: DeletionDeps = {
    profile: step("profile", () => (opts.profile === undefined ? profile() : opts.profile)),
    closeBilling: step("closeBilling", () => "done" as const),
    revokeGoogle: step("revokeGoogle", () => true),
    cutAccess: step("cutAccess", () => undefined),
    photoPaths: step("photoPaths", () => [...photos]),
    removePhotos: step("removePhotos", (paths: string[]) => {
      photos = photos.filter((p) => !paths.includes(p));
    }),
    leaveWaitlist: step("leaveWaitlist", () => undefined),
    deleteAuthUser: step("deleteAuthUser", () => {
      authUser = false;
    }),
  };
  return { deps, calls, photos: () => photos, authUser: () => authUser };
}

describe("suppression de compte", () => {
  afterEach(() => {
    delete process.env.CALENDAR_SECRET_KEY;
  });

  it("Stripe, Google, accès, photos, puis l'utilisateur Auth en dernier", async () => {
    process.env.CALENDAR_SECRET_KEY = key.toString("hex");
    const w = world();
    const report = await deleteAccount("u1", w.deps);
    expect(w.calls).toEqual(["profile", "closeBilling", "revokeGoogle", "cutAccess", "photoPaths", "removePhotos", "leaveWaitlist", "deleteAuthUser"]);
    expect(report).toEqual({ stripe: "done", googleRevoked: true, photosRemoved: 3 });
    expect(w.photos()).toEqual([]);
    expect(w.authUser()).toBe(false);
  });

  it("un échec Stripe arrête tout avant d'effacer quoi que ce soit", async () => {
    const w = world({ failOnce: "closeBilling" });
    await expect(deleteAccount("u1", w.deps)).rejects.toThrow(/closeBilling/);
    expect(w.calls).toEqual(["profile", "closeBilling"]);
    expect(w.authUser()).toBe(true);
  });

  it("idempotent : après un échec partiel (photos), relancer va au bout", async () => {
    process.env.CALENDAR_SECRET_KEY = key.toString("hex");
    const w = world({ failOnce: "removePhotos", photos: REMOVE_BATCH + 5 });
    await expect(deleteAccount("u1", w.deps)).rejects.toThrow(/removePhotos/);
    expect(w.authUser()).toBe(true);
    const report = await deleteAccount("u1", w.deps);
    expect(report.photosRemoved).toBe(REMOVE_BATCH + 5);
    expect(w.calls.filter((c) => c === "removePhotos")).toHaveLength(3);
    expect(w.photos()).toEqual([]);
    expect(w.authUser()).toBe(false);
  });

  it("idempotent : si la suppression Auth échoue, relancer refait chaque étape sans erreur", async () => {
    const w = world({ failOnce: "deleteAuthUser" });
    await expect(deleteAccount("u1", w.deps)).rejects.toThrow();
    expect(w.photos()).toEqual([]);
    await deleteAccount("u1", w.deps);
    expect(w.authUser()).toBe(false);
  });

  it("révocation Google au mieux : un échec réseau ne bloque pas", async () => {
    process.env.CALENDAR_SECRET_KEY = key.toString("hex");
    const w = world({ failOnce: "revokeGoogle" });
    const report = await deleteAccount("u1", w.deps);
    expect(report.googleRevoked).toBe(false);
    expect(w.authUser()).toBe(false);
  });

  it("sans Stripe ni Google (ou jeton illisible) : rien à annuler ni révoquer", async () => {
    const w = world({ profile: profile({ stripe_customer_id: null, stripe_subscription_id: null }), photos: 0 });
    // Pas de clé : le jeton chiffré est illisible, on ne peut pas le révoquer mais on l'efface.
    expect(await deleteAccount("u1", w.deps)).toEqual({ stripe: "none", googleRevoked: null, photosRemoved: 0 });
    expect(w.calls).toEqual(["profile", "cutAccess", "photoPaths", "leaveWaitlist", "deleteAuthUser"]);
  });

  it("profil absent (déjà effacé) : supprime quand même l'utilisateur", async () => {
    const w = world({ profile: null, photos: 0 });
    await deleteAccount("u1", w.deps);
    expect(w.authUser()).toBe(false);
  });
});

describe("listTree", () => {
  it("parcourt les sous-dossiers et les pages", async () => {
    const tree: Record<string, { name: string; id: string | null }[]> = {
      u1: [
        { name: "p1", id: null },
        { name: "p2", id: null },
      ],
      "u1/p1": [
        { name: "a.jpg", id: "1" },
        { name: "b.jpg", id: "2" },
        { name: "c.jpg", id: "3" },
      ],
      "u1/p2": [],
    };
    const list = vi.fn(async (path: string, offset: number) => (tree[path] ?? []).slice(offset, offset + 2));
    expect(await listTree("u1", list, 2)).toEqual(["u1/p1/a.jpg", "u1/p1/b.jpg", "u1/p1/c.jpg"]);
    expect(list).toHaveBeenCalledWith("u1/p1", 2);
  });
});

describe("les données suivent l'utilisateur", () => {
  // Tables sans propriétaire, qui ne gardent rien de personnel : identifiants d'événements Stripe et Telegram.
  // « waitlist » garde une adresse, sans compte : deleteAccount la retire à part (leaveWaitlist).
  const GLOBAL = new Set(["stripe_events", "telegram_updates", "waitlist", "site_chat_days", "site_chat_visitors", "price_test_answers"]);
  const dir = join(__dirname, "../supabase/migrations");
  const sql = readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .map((f) => readFileSync(join(dir, f), "utf8"))
    .join("\n");

  it("chaque table d'utilisateur est effacée en cascade avec auth.users", () => {
    const tables = [...sql.matchAll(/create table if not exists (\w+) \(([\s\S]*?)\n\);/g)];
    expect(tables.length).toBeGreaterThan(20);
    for (const [, name, body] of tables) {
      if (GLOBAL.has(name)) continue;
      expect(body, name).toMatch(/(owner|user_id) uuid[^,\n]*references auth\.users\(id\) on delete cascade/);
    }
  });
});
