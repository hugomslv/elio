import { afterEach, describe, expect, it, vi } from "vitest";

// DNS simulé : chaque nom pointe vers l'adresse choisie par le test.
const dns: Record<string, string[]> = {};
vi.mock("node:dns/promises", () => ({
  lookup: async (host: string) => (dns[host] ?? ["93.184.216.34"]).map((address) => ({ address, family: address.includes(":") ? 6 : 4 })),
}));

const { assertPublicHttps, isPrivateIp, safeFetch, UnsafeUrl } = await import("@/lib/safeFetch");

describe("adresses internes", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:a9fe:a9fe"])(
    "%s est interne",
    (ip) => expect(isPrivateIp(ip)).toBe(true),
  );

  it.each(["93.184.216.34", "172.32.0.1", "8.8.8.8", "2001:4860:4860::8888"])("%s est publique", (ip) => expect(isPrivateIp(ip)).toBe(false));
});

describe("assertPublicHttps", () => {
  it("accepte un lien https public", async () => {
    await expect(assertPublicHttps("https://planning.ecole.ch/ical?id=1")).resolves.toBeInstanceOf(URL);
  });

  it.each([
    "http://planning.ecole.ch/ical",
    "https://localhost/ical",
    "https://api.localhost/ical",
    "https://127.0.0.1/ical",
    "https://[::1]/ical",
    "https://169.254.169.254/latest/meta-data",
    "https://10.0.0.5/ical",
    "https://2130706433/ical", // 127.0.0.1 en décimal, normalisé par URL
    "https://user:pass@planning.ecole.ch/ical",
  ])("refuse %s", async (url) => {
    await expect(assertPublicHttps(url)).rejects.toBeInstanceOf(UnsafeUrl);
  });

  it("refuse un nom de domaine qui résout vers une adresse privée", async () => {
    dns["interne.exemple.ch"] = ["93.184.216.34", "192.168.0.10"];
    await expect(assertPublicHttps("https://interne.exemple.ch/ical")).rejects.toBeInstanceOf(UnsafeUrl);
  });
});

describe("safeFetch", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("revérifie la cible d'une redirection", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 302, headers: { location: "https://127.0.0.1/admin" } }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(safeFetch("https://planning.ecole.ch/ical")).rejects.toBeInstanceOf(UnsafeUrl);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("suit une redirection vers une adresse publique", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: "/v2/ical" } }))
      .mockResolvedValueOnce(new Response("BEGIN:VCALENDAR\nEND:VCALENDAR", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await safeFetch("https://planning.ecole.ch/ical");
    expect(res.status).toBe(200);
    expect(String(fetchMock.mock.calls[1][0])).toBe("https://planning.ecole.ch/v2/ical");
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: "manual" });
  });
});
