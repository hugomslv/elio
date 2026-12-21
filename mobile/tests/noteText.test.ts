import { describe, expect, it } from "vitest";
import {
  tagsOf,
  activeLinkQuery,
  completeLink,
  deducedTitle,
  editorTitle,
  isEmptyNote,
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
  it("titre stocké par le serveur égal à la première ligne : l'extrait ne la répète pas", () => {
    expect(noteExcerpt({ title: "Courses", text: "Courses\nlait" })).toBe("lait");
    expect(noteExcerpt({ title: "Repas avec Tom", text: "## Repas avec [[Tom]]\nsuite" })).toBe("suite");
  });
});

describe("deducedTitle et editorTitle", () => {
  it("même règle que le serveur", () => {
    expect(deducedTitle("\n\n## Repas avec [[Tom]] et [[Élodie Martin|Élo]]\nsuite")).toBe("Repas avec Tom et Élo");
    expect(deducedTitle("a".repeat(120))).toBe(`${"a".repeat(79)}…`);
    expect(deducedTitle(" \n\t\n")).toBeNull();
    expect(deducedTitle("#\n")).toBeNull();
  });
  it("le champ Titre reste vide quand le titre n'est que la première ligne", () => {
    expect(editorTitle({ title: "Courses", text: "Courses\nlait" })).toBe("");
    expect(editorTitle({ title: null, text: "Courses" })).toBe("");
    expect(editorTitle({ title: "Liste du samedi", text: "Courses\nlait" })).toBe("Liste du samedi");
    // Note créée par un lien [[Pierre]] : vide, son titre doit rester visible.
    expect(editorTitle({ title: "Pierre", text: "" })).toBe("Pierre");
  });
});

describe("isEmptyNote", () => {
  it("vide seulement sans titre, sans texte et sans tags", () => {
    expect(isEmptyNote({ title: " ", text: "\n ", tags: [] })).toBe(true);
    expect(isEmptyNote({ title: "", text: "x", tags: [] })).toBe(false);
    expect(isEmptyNote({ title: "T", text: "", tags: [] })).toBe(false);
    expect(isEmptyNote({ title: "", text: "", tags: ["école"] })).toBe(false);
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

describe("tagsOf", () => {
  it("classe les tags par fréquence puis par ordre alphabétique", () => {
    const notes = [{ tags: ["école", "idées"] }, { tags: ["idées", "idées"] }, { tags: ["business"] }];
    expect(tagsOf(notes)).toEqual(["idées", "business", "école"]);
    expect(tagsOf(notes, 1)).toEqual(["idées"]);
    expect(tagsOf([])).toEqual([]);
  });
});
