import { describe, expect, it, vi } from "vitest";
import { fetchPreview, PREVIEW_MAX_BYTES, readBounded, type Fetcher } from "@/lib/linkPreview";

const html = (body: string, init: ResponseInit = {}) =>
  new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8" }, ...init });

describe("fetchPreview (fetch simulé)", () => {
  it("lit les balises Open Graph d'une page", async () => {
    const fetcher = vi.fn<Fetcher>(async () =>
      html(`<meta property="og:title" content="Le meilleur ramen"><meta property="og:image" content="https://exemple.ch/r.jpg">`),
    );
    expect(await fetchPreview("https://exemple.ch/ramen", fetcher)).toEqual({
      kind: "other",
      title: "Le meilleur ramen",
      image: "https://exemple.ch/r.jpg",
      siteName: "exemple.ch",
    });
    const [, init] = fetcher.mock.calls[0];
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("TikTok passe par son oEmbed public", async () => {
    const fetcher = vi.fn<Fetcher>(async (url) => {
      expect(url).toMatch(/^https:\/\/www\.tiktok\.com\/oembed\?url=/);
      return Response.json({ title: "Recette de pâtes", thumbnail_url: "https://p16.tiktokcdn.com/t.jpg", provider_name: "TikTok" });
    });
    expect(await fetchPreview("https://www.tiktok.com/@chef/video/1", fetcher)).toEqual({
      kind: "tiktok",
      title: "Recette de pâtes",
      image: "https://p16.tiktokcdn.com/t.jpg",
      siteName: "TikTok",
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("oEmbed en échec : on lit la page", async () => {
    const fetcher = vi.fn<Fetcher>(async (url) =>
      url.includes("oembed") ? new Response("non", { status: 404 }) : html(`<title>Vidéo</title>`),
    );
    expect(await fetchPreview("https://youtu.be/abc", fetcher)).toMatchObject({ kind: "youtube", title: "Vidéo", siteName: "YouTube" });
  });

  it("un lien http est lu en https", async () => {
    const fetcher = vi.fn<Fetcher>(async () => html("<title>ok</title>"));
    await fetchPreview("http://exemple.ch/", fetcher);
    expect(fetcher.mock.calls[0][0]).toBe("https://exemple.ch/");
  });

  it("aperçu vide (mais lien gardé) si la page n'est pas du HTML, plante ou dépasse le délai", async () => {
    const empty = { kind: "instagram", title: null, image: null, siteName: "Instagram" };
    const pdf = vi.fn<Fetcher>(async () => new Response("%PDF", { headers: { "content-type": "application/pdf" } }));
    expect(await fetchPreview("https://www.instagram.com/p/x/", pdf)).toEqual(empty);
    const down = vi.fn<Fetcher>(async () => {
      throw new DOMException("délai dépassé", "TimeoutError");
    });
    expect(await fetchPreview("https://www.instagram.com/p/x/", down)).toEqual(empty);
  });

  it("par défaut, safeFetch refuse une adresse interne sans rien lire", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    expect(await fetchPreview("https://127.0.0.1/admin")).toEqual({ kind: "other", title: null, image: null, siteName: "127.0.0.1" });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("readBounded", () => {
  it("ne lit pas au-delà de la limite", async () => {
    const big = "a".repeat(PREVIEW_MAX_BYTES * 3);
    expect((await readBounded(new Response(big))).length).toBe(PREVIEW_MAX_BYTES);
    expect(await readBounded(new Response("court"), 10)).toBe("court");
    expect(await readBounded(new Response("0123456789abc"), 10)).toBe("0123456789");
  });
});
