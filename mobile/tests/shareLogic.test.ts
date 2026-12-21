import { describe, expect, it } from "vitest";
import {
  buildShareBody,
  displayUrl,
  MAX_IMAGE_SIDE,
  normalizeShare,
  redirectSharePath,
  resizeFor,
  resultTitle,
  SHARE_LIMITS,
  shareTitle,
  type SharedContent,
} from "../lib/shareLogic";

const file = (mimeType: string, path = "/tmp/a.png", width: number | null = 1170, height: number | null = 2532) => ({
  fileName: "a",
  mimeType,
  path,
  size: 1000,
  width,
  height,
  duration: null,
});

describe("normalizeShare", () => {
  it("garde un texte, nettoyé", () => {
    expect(normalizeShare({ text: "  Salut\r\nça va ?  ", webUrl: null, files: null })).toEqual({
      text: "Salut\nça va ?",
      url: null,
      images: [],
    });
  });

  it("retire le texte quand ce n'est que le lien", () => {
    expect(normalizeShare({ text: "https://ex.ch/a", webUrl: "https://ex.ch/a", files: null })).toEqual({
      text: null,
      url: "https://ex.ch/a",
      images: [],
    });
  });

  it("garde le texte autour d'un lien", () => {
    const c = normalizeShare({ text: "Regarde https://ex.ch/a", webUrl: "https://ex.ch/a", files: null });
    expect(c?.text).toBe("Regarde https://ex.ch/a");
    expect(c?.url).toBe("https://ex.ch/a");
  });

  it("garde au plus 3 images, ajoute file:// aux chemins bruts et ignore vidéos et PDF", () => {
    const c = normalizeShare({
      text: null,
      webUrl: null,
      files: [
        file("image/png", "/a.png"),
        file("video/mp4", "/v.mp4"),
        file("application/pdf", "/d.pdf"),
        file("image/heic", "file:///b.heic"),
        file("image/jpeg", "/c.jpg"),
        file("image/jpeg", "/d.jpg"),
      ],
    });
    expect(c?.images.map((i) => i.uri)).toEqual(["file:///a.png", "file:///b.heic", "file:///c.jpg"]);
    expect(c?.images[0]).toEqual({ uri: "file:///a.png", width: 1170, height: 2532 });
  });

  it("renvoie null quand rien n'est exploitable", () => {
    expect(normalizeShare({ text: "  ", webUrl: null, files: [file("video/mp4")] })).toBeNull();
    expect(normalizeShare({ text: null, webUrl: null, files: null })).toBeNull();
  });

  it("borne un texte très long", () => {
    const c = normalizeShare({ text: "x".repeat(SHARE_LIMITS.maxTextChars + 50), webUrl: null, files: null });
    expect(c?.text).toHaveLength(SHARE_LIMITS.maxTextChars);
  });
});

describe("resizeFor", () => {
  it("réduit le côté le plus long", () => {
    expect(resizeFor(1170, 2532)).toEqual({ height: MAX_IMAGE_SIDE });
    expect(resizeFor(4000, 3000)).toEqual({ width: MAX_IMAGE_SIDE });
  });

  it("laisse les petites images et les tailles inconnues", () => {
    expect(resizeFor(800, 1200)).toBeNull();
    expect(resizeFor(MAX_IMAGE_SIDE, MAX_IMAGE_SIDE)).toBeNull();
    expect(resizeFor(null, 3000)).toBeNull();
  });
});

describe("buildShareBody", () => {
  const content: SharedContent = { text: "Salut", url: "https://ex.ch/", images: [] };

  it("omet les champs vides", () => {
    expect(buildShareBody({ text: null, url: null, images: [] }, "   ", [])).toEqual({});
  });

  it("met le texte, le lien, le mot et les images", () => {
    expect(buildShareBody(content, "  c'est Neil ", ["AAA", "BBB"])).toEqual({
      text: "Salut",
      url: "https://ex.ch/",
      note: "c'est Neil",
      images: [{ data: "AAA" }, { data: "BBB" }],
    });
  });

  it("borne le mot ajouté", () => {
    expect(buildShareBody(content, "y".repeat(SHARE_LIMITS.maxNoteChars + 10), []).note).toHaveLength(SHARE_LIMITS.maxNoteChars);
  });
});

describe("affichage", () => {
  const img = { uri: "file:///a", width: 1, height: 1 };

  it("titre de l'aperçu", () => {
    expect(shareTitle({ text: "a", url: null, images: [img, img] })).toBe("2 captures");
    expect(shareTitle({ text: "a", url: null, images: [img] })).toBe("Une capture");
    expect(shareTitle({ text: "a", url: "https://x.ch", images: [] })).toBe("Un message");
    expect(shareTitle({ text: null, url: "https://x.ch", images: [] })).toBe("Un lien");
  });

  it("titre du résultat", () => {
    expect(resultTitle({ saved: [] })).toBe("C'est lu");
    expect(resultTitle({ saved: [{ kind: "note", label: "a" }] })).toBe("C'est rangé");
    expect(resultTitle({ saved: [{ kind: "note", label: "a" }, { kind: "task", label: "b" }] })).toBe("2 choses rangées");
  });

  it("lien raccourci", () => {
    expect(displayUrl("https://www.galaxus.ch/fr/s1/order/")).toBe("galaxus.ch/fr/s1/order");
    expect(displayUrl("http://ex.ch")).toBe("ex.ch");
  });
});

describe("redirectSharePath", () => {
  it("renvoie le lien de l'extension vers l'accueil", () => {
    expect(redirectSharePath("elio://dataUrl=elioShareKey")).toBe("/");
    expect(redirectSharePath("dataUrl=elioShareKey#media")).toBe("/");
  });

  it("laisse passer les autres liens", () => {
    expect(redirectSharePath("/person/42")).toBe("/person/42");
    expect(redirectSharePath("elio://google?status=ok")).toBe("elio://google?status=ok");
  });
});
