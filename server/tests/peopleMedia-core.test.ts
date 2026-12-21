import { describe, expect, it } from "vitest";
import {
  cleanImageUrl,
  cleanText,
  cleanUrl,
  ideasInput,
  isJpeg,
  linkInput,
  linkKind,
  memoryInput,
  oembedUrl,
  parseOembed,
  parseOpenGraph,
  pathBelongsTo,
  photoMetaOk,
  photoInput,
  photoPath,
  readBody,
  urlMentioned,
  uuidSegments,
} from "@/lib/peopleMedia-core";

const U = "0b9d6a4e-3f7a-4c1e-9a52-2d6f0e8b7c11";
const P = "1b9d6a4e-3f7a-4c1e-9a52-2d6f0e8b7c12";
const F = "2b9d6a4e-3f7a-4c1e-9a52-2d6f0e8b7c13";

describe("chemins Storage", () => {
  it("photoPath : <owner>/<person>/<uuid>.jpg", () => {
    expect(photoPath(U, P, F)).toBe(`${U}/${P}/${F}.jpg`);
  });
  it("photoPath refuse tout identifiant qui n'est pas un uuid (pas de ../)", () => {
    expect(() => photoPath("..", P, F)).toThrow();
    expect(() => photoPath(U, `${P}/..`, F)).toThrow();
  });
  it("pathBelongsTo vérifie le compte et la fiche", () => {
    expect(pathBelongsTo(`${U}/${P}/${F}.jpg`, U, P)).toBe(true);
    expect(pathBelongsTo(`${P}/${P}/${F}.jpg`, U, P)).toBe(false);
    expect(pathBelongsTo(`${U}/${F}/${F}.jpg`, U, P)).toBe(false);
    expect(pathBelongsTo(`${U}/${P}/x/${F}.jpg`, U, P)).toBe(false);
    expect(pathBelongsTo(`${U}/${P}/${F}.png`, U, P)).toBe(false);
  });
  it("isJpeg lit la signature FF D8 FF", () => {
    expect(isJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xdb]))).toBe(true);
    expect(isJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(false);
    expect(isJpeg(new Uint8Array([0xff, 0xd8]))).toBe(false);
  });
  it("photoMetaOk exige image/jpeg, une taille non nulle et 5 Mo au plus", () => {
    expect(photoMetaOk({ size: 300_000, contentType: "image/jpeg" })).toBe(true);
    expect(photoMetaOk({ size: 5 * 1024 * 1024 + 1, contentType: "image/jpeg" })).toBe(false);
    expect(photoMetaOk({ size: 0, contentType: "image/jpeg" })).toBe(false);
    expect(photoMetaOk({ contentType: "image/jpeg" })).toBe(false);
    expect(photoMetaOk({ size: 300_000 })).toBe(false);
    expect(photoMetaOk({ size: 300_000, contentType: "image/svg+xml" })).toBe(false);
  });
  it("uuidSegments lit les identifiants d'une route imbriquée dans l'ordre", () => {
    expect(uuidSegments(new Request(`http://x/api/people/${P}/photos/${F}`))).toEqual([P, F]);
    expect(uuidSegments(new Request(`http://x/api/people/abc/photos`))).toEqual([]);
  });
});

describe("validation des corps", () => {
  const body = (b: unknown) => new Request("http://x", { method: "POST", body: JSON.stringify(b) });
  it("souvenir : texte obligatoire, date AAAA-MM-JJ facultative", async () => {
    expect(await readBody(body({ text: "  Concert  ", date: "2026-11-02" }), memoryInput)).toEqual({ text: "Concert", date: "2026-11-02" });
    expect(await readBody(body({ text: "Concert" }), memoryInput)).toEqual({ text: "Concert" });
    expect(await readBody(body({ text: "   " }), memoryInput)).toBeNull();
    expect(await readBody(body({ text: "x", date: "02.11.2026" }), memoryInput)).toBeNull();
    expect(await readBody(body({ text: "x".repeat(2001) }), memoryInput)).toBeNull();
    expect(await readBody(new Request("http://x", { method: "POST", body: "{cassé" }), memoryInput)).toBeNull();
  });
  it("lien, photo et idées", async () => {
    expect(await readBody(body({ url: "tiktok.com/@lea", note: "drôle" }), linkInput)).toEqual({ url: "tiktok.com/@lea", note: "drôle" });
    expect(await readBody(body({ url: "" }), linkInput)).toBeNull();
    expect(await readBody(body({ kind: "avatar" }), photoInput)).toEqual({ kind: "avatar" });
    expect(await readBody(body({ kind: "gallery", memoryId: F }), photoInput)).toEqual({ kind: "gallery", memoryId: F });
    expect(await readBody(body({ kind: "video" }), photoInput)).toBeNull();
    expect(await readBody(body({ kind: "gallery", memoryId: "../x" }), photoInput)).toBeNull();
    expect(await readBody(body({ ideas: [" Resto thaï "] }), ideasInput)).toEqual({ ideas: ["Resto thaï"] });
    expect(await readBody(body({ ideas: [""] }), ideasInput)).toBeNull();
    expect(await readBody(body({ ideas: new Array(51).fill("x") }), ideasInput)).toBeNull();
  });
});

describe("liens", () => {
  it("cleanUrl : http(s) seulement, schéma ajouté si absent, sans ancre", () => {
    expect(cleanUrl("tiktok.com/@lea/video/1")).toBe("https://tiktok.com/@lea/video/1");
    expect(cleanUrl(" https://www.instagram.com/p/abc/#x ")).toBe("https://www.instagram.com/p/abc/");
    expect(cleanUrl("http://exemple.ch")).toBe("http://exemple.ch/");
    expect(cleanUrl("javascript:alert(1)")).toBeNull();
    expect(cleanUrl("file:///etc/passwd")).toBeNull();
    expect(cleanUrl("https://joe:secret@exemple.ch")).toBeNull();
    expect(cleanUrl("pas un lien")).toBeNull();
    expect(cleanUrl("localhost")).toBeNull();
  });
  it("linkKind reconnaît TikTok, Instagram, YouTube", () => {
    expect(linkKind("https://vm.tiktok.com/ZM123/")).toBe("tiktok");
    expect(linkKind("https://www.instagram.com/reel/abc/")).toBe("instagram");
    expect(linkKind("https://youtu.be/dQw4w9WgXcQ")).toBe("youtube");
    expect(linkKind("https://m.youtube.com/watch?v=1")).toBe("youtube");
    expect(linkKind("https://faketiktok.com/x")).toBe("other");
    expect(linkKind("https://exemple.ch")).toBe("other");
  });
  it("urlMentioned : le lien doit figurer dans le message", () => {
    const text = "Regarde ça pour Léa : https://www.tiktok.com/@chef/video/42, elle va adorer.";
    expect(urlMentioned("https://www.tiktok.com/@chef/video/42", text)).toBe(true);
    expect(urlMentioned("https://www.tiktok.com/@chef/video/43", text)).toBe(false);
    expect(urlMentioned("instagram.com/p/x", "garde instagram.com/p/x pour Tom")).toBe(true);
    expect(urlMentioned("javascript:alert(1)", "javascript:alert(1)")).toBe(false);
  });
  it("oembedUrl seulement pour TikTok et YouTube", () => {
    expect(oembedUrl("https://www.tiktok.com/@a/video/1", "tiktok")).toBe(
      "https://www.tiktok.com/oembed?url=https%3A%2F%2Fwww.tiktok.com%2F%40a%2Fvideo%2F1",
    );
    expect(oembedUrl("https://youtu.be/x", "youtube")).toMatch(/^https:\/\/www\.youtube\.com\/oembed\?format=json&url=/);
    expect(oembedUrl("https://instagram.com/p/x", "instagram")).toBeNull();
  });
});

describe("aperçu Open Graph", () => {
  const page = "https://exemple.ch/recette/pad-thai";
  it("lit og:title, og:image (relative résolue) et og:site_name, entités décodées", () => {
    const html = `<html><head>
      <title>Titre de secours</title>
      <meta property="og:title" content="Pad thaï &amp; citron vert">
      <meta content='/img/pad.jpg' property='og:image' />
      <meta property="og:site_name" content="Cuisine &#233;t&#xE9;">
    </head><body>…</body></html>`;
    expect(parseOpenGraph(html, page)).toEqual({
      title: "Pad thaï & citron vert",
      image: "https://exemple.ch/img/pad.jpg",
      siteName: "Cuisine été",
    });
  });
  it("retombe sur twitter:title puis <title>, refuse une image http ou data:", () => {
    expect(parseOpenGraph(`<meta name="twitter:title" content="Tweet"><meta property="og:image" content="http://x.ch/a.jpg">`, page)).toEqual({
      title: "Tweet",
      image: null,
      siteName: null,
    });
    expect(parseOpenGraph(`<title>  Juste   le titre </title><meta property="og:image" content="data:image/png;base64,AAA">`, page)).toEqual({
      title: "Juste le titre",
      image: null,
      siteName: null,
    });
    expect(parseOpenGraph("rien du tout", page)).toEqual({ title: null, image: null, siteName: null });
  });
  it("coupe un titre trop long", () => {
    expect(cleanText("a".repeat(300))?.length).toBe(200);
    expect(cleanImageUrl("https://cdn.ch/" + "a".repeat(3000), page)).toBeNull();
  });
  it("parseOembed lit title, thumbnail_url et provider_name", () => {
    expect(parseOembed({ title: "Recette", thumbnail_url: "https://p16.tiktokcdn.com/x.jpg", provider_name: "TikTok" }, page)).toEqual({
      title: "Recette",
      image: "https://p16.tiktokcdn.com/x.jpg",
      siteName: "TikTok",
    });
    expect(parseOembed("n'importe quoi", page)).toEqual({ title: null, image: null, siteName: null });
  });
});
