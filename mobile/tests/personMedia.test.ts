import { describe, expect, it } from "vitest";
import {
  addIdea,
  base64ToBytes,
  findPerson,
  linkIcon,
  linkTag,
  memoryDateLabel,
  mentionSegments,
  removeIdea,
  shortUrl,
} from "../lib/personMediaLogic";

const people = [
  { id: "1", name: "Léa Martin" },
  { id: "2", name: "Tom" },
  { id: "3", name: "Tom Dupuis" },
];

describe("findPerson", () => {
  it("nom complet sans accents ni casse, puis prénom s'il est unique", () => {
    expect(findPerson("lea martin", people)?.id).toBe("1");
    expect(findPerson("Léa", people)?.id).toBe("1");
    expect(findPerson("Tom", people)?.id).toBe("2"); // nom complet exact d'abord
    expect(findPerson("Noé", people)).toBeNull();
    expect(findPerson("  ", people)).toBeNull();
  });
});

describe("mentionSegments", () => {
  it("rend les [[Nom]] cliquables vers la fiche, sans crochets", () => {
    expect(mentionSegments("Sœur de [[Léa]], amie de [[Tom Dupuis|Toto]].", people)).toEqual([
      { text: "Sœur de ", personId: null },
      { text: "Léa", personId: "1" },
      { text: ", amie de ", personId: null },
      { text: "Toto", personId: "3" },
      { text: ".", personId: null },
    ]);
  });
  it("un [[...]] inconnu reste du texte", () => {
    expect(mentionSegments("Voir [[Recette pad thaï]] ok", people)).toEqual([{ text: "Voir Recette pad thaï ok", personId: null }]);
    expect(mentionSegments("", people)).toEqual([]);
  });
});

describe("memoryDateLabel", () => {
  it("cache l'année en cours", () => {
    expect(memoryDateLabel("2026-06-12", "2026-12-21")).toBe("12 juin");
    expect(memoryDateLabel("2025-03-01", "2026-12-21")).toBe("1er mars 2025");
    expect(memoryDateLabel(null, "2026-12-21")).toBe("");
  });
});

describe("idées", () => {
  it("ajoute en tête sans doublon, retire", () => {
    expect(addIdea(["Ski"], "  Resto   thaï ")).toEqual(["Resto thaï", "Ski"]);
    expect(addIdea(["Ski"], "ski")).toEqual(["Ski"]);
    expect(addIdea(["Ski"], "   ")).toEqual(["Ski"]);
    expect(removeIdea(["Ski", "Resto"], "Ski")).toEqual(["Resto"]);
  });
});

describe("liens", () => {
  it("icône par type et adresse courte", () => {
    expect(linkIcon("tiktok")).toBe("logo-tiktok");
    expect(linkIcon("other")).toBe("link-outline");
    expect(shortUrl("https://www.exemple.ch/")).toBe("exemple.ch");
    expect(shortUrl("https://exemple.ch/" + "a".repeat(80), 20)).toHaveLength(20);
  });
});

describe("base64ToBytes", () => {
  it("décode comme Buffer, avec ou sans remplissage", () => {
    const cases: [string, number[]][] = [
      ["", []],
      ["/w==", [0xff]],
      ["/9g=", [0xff, 0xd8]],
      ["/9j/", [0xff, 0xd8, 0xff]],
      ["AQIDBAX6+w==", [1, 2, 3, 4, 5, 250, 251]],
    ];
    for (const [b64, bytes] of cases) {
      expect([...base64ToBytes(b64)]).toEqual(bytes);
      expect([...base64ToBytes(b64.replace(/=+$/, ""))]).toEqual(bytes);
    }
  });
});

describe("linkTag", () => {
  it("nomme le réseau, ou le site", () => {
    expect(linkTag({ kind: "tiktok", url: "https://www.tiktok.com/@a/video/1", siteName: "TikTok" })).toBe("TIKTOK");
    expect(linkTag({ kind: "other", url: "https://www.galaxus.ch/fr/s1/product/1", siteName: null })).toBe("GALAXUS.CH");
    expect(linkTag({ kind: "other", url: "https://exemple.ch", siteName: "Le Temps" })).toBe("LE TEMPS");
  });
});
