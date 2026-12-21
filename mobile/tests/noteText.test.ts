import { describe, expect, it } from "vitest";
import {
  activeLinkQuery,
  completeLink,
  matchesNote,
  noteExcerpt,
  noteTitle,
  resolveLink,
  splitSegments,
  suggestLinks,
} from "../lib/noteText";

describe("noteTitle et noteExcerpt", () => {
  it("titre explicite, sinon première ligne nettoyée", () => {
    expect(noteTitle({ title: " Courses ", text: "lait" })).toBe("Courses");
    expect(noteTitle({ title: null, text: "\n# Idées pour [[Léa|elle]]\nsuite" })).toBe("Idées pour elle");
    expect(noteTitle({ title: null, text: "  " })).toBe("Sans titre");
  });
  it("extrait sans la ligne de titre, liens à plat", () => {
    expect(noteExcerpt({ title: null, text: "Titre\n- voir [[Tom]]\n\nencore" })).toBe("voir Tom encore");
    expect(noteExcerpt({ title: "T", text: "première ligne" })).toBe("première ligne");
    expect(noteExcerpt({ title: null, text: "seule" })).toBe("");
    expect(noteExcerpt({ title: "T", text: "x".repeat(300) }).length).toBe(140);
  });
});

describe("matchesNote", () => {
  const n = { title: "Révisions", text: "chapitre 3 avec Zoé", tags: ["école"] };
  it("cherche sans accents ni casse dans titre, texte et tags", () => {
    expect(matchesNote(n, "revis")).toBe(true);
    expect(matchesNote(n, "ZOE")).toBe(true);
    expect(matchesNote(n, "ecole")).toBe(true);
    expect(matchesNote(n, "math")).toBe(false);
    expect(matchesNote(n, "  ")).toBe(true);
  });
});

describe("splitSegments", () => {
  it("découpe texte et liens, avec alias et section", () => {
    expect(splitSegments("Voir [[Léa Martin]] et [[Projet#But|le projet]].")).toEqual([
      { kind: "text", text: "Voir " },
      { kind: "link", target: "Léa Martin", label: "Léa Martin" },
      { kind: "text", text: " et " },
      { kind: "link", target: "Projet", label: "le projet" },
      { kind: "text", text: "." },
    ]);
  });
  it("laisse en texte les crochets vides, non fermés ou sur deux lignes", () => {
    expect(splitSegments("a [[ ]] b [[ouvert\n]] c")).toEqual([{ kind: "text", text: "a [[ ]] b [[ouvert\n]] c" }]);
    expect(splitSegments("")).toEqual([]);
  });
});

describe("activeLinkQuery", () => {
  it("détecte un lien en cours de saisie", () => {
    const t = "Dîner avec [[Lé";
    expect(activeLinkQuery(t, t.length)).toEqual({ start: 11, query: "Lé" });
    expect(activeLinkQuery("[[", 2)).toEqual({ start: 0, query: "" });
  });
  it("ignore un lien déjà fermé, un saut de ligne ou un alias", () => {
    expect(activeLinkQuery("[[Léa]] ok", 10)).toBeNull();
    expect(activeLinkQuery("[[Léa\nok", 8)).toBeNull();
    expect(activeLinkQuery("[[Léa|el", 8)).toBeNull();
    expect(activeLinkQuery("rien", 4)).toBeNull();
  });
  it("tient compte de la position du curseur", () => {
    const t = "[[Léa]] puis [[To";
    expect(activeLinkQuery(t, 4)).toEqual({ start: 0, query: "Lé" });
  });
});

describe("completeLink", () => {
  it("ferme le lien et place le curseur après", () => {
    expect(completeLink("avec [[Lé et", 5, 9, "Léa Martin")).toEqual({ text: "avec [[Léa Martin]] et", cursor: 19 });
  });
  it("reprend des ]] déjà tapés", () => {
    expect(completeLink("[[Lé]]!", 0, 4, "Léa")).toEqual({ text: "[[Léa]]!", cursor: 7 });
  });
});

const people = [
  { id: "p1", name: "Léa Martin" },
  { id: "p2", name: "Tom Dubois" },
  { id: "p3", name: "Léa Roux" },
];
const notes = [
  { id: "n1", title: "Projet Léo", text: "" },
  { id: "n2", title: null, text: "Leçons de piano\nmardi" },
  { id: "n3", title: null, text: "" },
];

describe("suggestLinks", () => {
  it("personnes et notes qui contiennent la saisie, débuts de mot d'abord", () => {
    expect(suggestLinks("le", people, notes).map((s) => s.label)).toEqual([
      "Léa Martin",
      "Léa Roux",
      "Leçons de piano",
      "Projet Léo",
    ]);
  });
  it("exclut la note courante et les notes vides, respecte la limite", () => {
    expect(suggestLinks("", people, notes, { exclude: "n1" }).map((s) => s.id)).toEqual(["p1", "p3", "p2", "n2"]);
    expect(suggestLinks("", people, notes, { limit: 2 })).toHaveLength(2);
  });
});

describe("resolveLink", () => {
  it("nom complet, prénom unique, puis titre de note", () => {
    expect(resolveLink("lea martin", people, notes)).toEqual({ type: "person", id: "p1", label: "Léa Martin" });
    expect(resolveLink("Tom", people, notes)?.id).toBe("p2");
    expect(resolveLink("Léa", people, notes)).toBeNull();
    expect(resolveLink("leçons de piano", people, notes)).toEqual({ type: "note", id: "n2", label: "Leçons de piano" });
  });
});
