import { describe, expect, it, vi } from "vitest";
import { forgetDevice, once, type ForgetDeps } from "../lib/forgetDevice";

function deps(over: Partial<ForgetDeps> = {}) {
  const store = { token: "ExponentPushToken[abc]" as string | null };
  const d = {
    readToken: vi.fn(async () => store.token),
    clearToken: vi.fn(async () => {
      store.token = null;
    }),
    accessToken: vi.fn(async (): Promise<string | null> => "jwt"),
    unregister: vi.fn(async (_push: string, _access: string) => undefined),
    ...over,
  };
  return { d, store };
}

describe("forgetDevice", () => {
  it("retire le jeton côté serveur puis l'oublie localement", async () => {
    const { d, store } = deps();
    expect(await forgetDevice(d)).toBe("server");
    expect(d.unregister).toHaveBeenCalledWith("ExponentPushToken[abc]", "jwt");
    expect(store.token).toBeNull();
  });

  it("session perdue : pas d'appel au serveur, oubli local", async () => {
    const { d, store } = deps({ accessToken: vi.fn(async () => null) });
    expect(await forgetDevice(d)).toBe("local");
    expect(d.unregister).not.toHaveBeenCalled();
    expect(store.token).toBeNull();
  });

  it("serveur qui refuse (401) ou rafraîchissement en échec : oubli local", async () => {
    const refused = deps({ unregister: vi.fn(async () => Promise.reject(new Error("401"))) });
    expect(await forgetDevice(refused.d)).toBe("local");
    expect(refused.store.token).toBeNull();

    const noRefresh = deps({ accessToken: vi.fn(async () => Promise.reject(new Error("refresh"))) });
    expect(await forgetDevice(noRefresh.d)).toBe("local");
    expect(noRefresh.store.token).toBeNull();
  });

  it("hors ligne : n'attend pas plus que le délai", async () => {
    vi.useFakeTimers();
    try {
      const { d, store } = deps({ unregister: vi.fn(() => new Promise<undefined>(() => {})) });
      const result = forgetDevice({ ...d, timeoutMs: 4000 });
      await vi.advanceTimersByTimeAsync(4000);
      expect(await result).toBe("local");
      expect(store.token).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("pas de jeton sur cet appareil : rien à faire", async () => {
    const { d, store } = deps();
    store.token = null;
    expect(await forgetDevice(d)).toBe("none");
    expect(d.accessToken).not.toHaveBeenCalled();
    expect(d.clearToken).not.toHaveBeenCalled();
  });
});

describe("once", () => {
  it("plusieurs 401 simultanés : une seule déconnexion, puis de nouveau possible", async () => {
    let release!: () => void;
    const run = vi.fn(() => new Promise<void>((r) => (release = r)));
    const signOut = once(run);
    const a = signOut();
    const b = signOut();
    expect(run).toHaveBeenCalledTimes(1);
    release();
    await Promise.all([a, b]);
    void signOut();
    expect(run).toHaveBeenCalledTimes(2);
  });
});
