import { describe, expect, it, vi } from "vitest";
import { deleteAccountFlow, elioKeys, isDeleteWord } from "../lib/accountDeletion";

function deps(over: { remote?: () => Promise<void>; local?: () => Promise<void> } = {}) {
  const calls: string[] = [];
  return {
    calls,
    d: {
      remoteDelete: vi.fn(async () => {
        calls.push("remote");
        await over.remote?.();
      }),
      clearLocal: vi.fn(async () => {
        calls.push("local");
        await over.local?.();
      }),
      signOut: vi.fn(async () => {
        calls.push("signOut");
      }),
    },
  };
}

describe("confirmation tapée", () => {
  it("accepte SUPPRIMER, sans tenir compte de la casse ni des espaces", () => {
    expect(isDeleteWord("SUPPRIMER")).toBe(true);
    expect(isDeleteWord("  supprimer ")).toBe(true);
    expect(isDeleteWord("supprime")).toBe(false);
    expect(isDeleteWord("")).toBe(false);
  });
});

describe("état local oublié", () => {
  it("retire les clés d'Elio, pas la session Supabase (fermée par signOut)", () => {
    expect(elioKeys(["elio.onboarding.done", "elio.push.token", "sb-abcd-auth-token", "autre"])).toEqual([
      "elio.onboarding.done",
      "elio.push.token",
    ]);
  });
});

describe("deleteAccountFlow", () => {
  it("serveur, puis nettoyage local, puis déconnexion", async () => {
    const { d, calls } = deps();
    await deleteAccountFlow(d);
    expect(calls).toEqual(["remote", "local", "signOut"]);
  });

  it("échec du serveur : rien n'est effacé ici, la session reste ouverte", async () => {
    const { d, calls } = deps({ remote: async () => Promise.reject(new Error("502")) });
    await expect(deleteAccountFlow(d)).rejects.toThrow("502");
    expect(calls).toEqual(["remote"]);
  });

  it("un nettoyage local raté n'empêche pas la déconnexion", async () => {
    const { d, calls } = deps({ local: async () => Promise.reject(new Error("stockage")) });
    await deleteAccountFlow(d);
    expect(calls).toEqual(["remote", "local", "signOut"]);
  });
});
