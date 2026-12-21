import { describe, expect, it } from "vitest";
import { buildGraph, detectMentions, extractWikiLinks, normalize, noteTitle, planLinks, resolveTarget, type NoteLite, type PersonLite } from "@/lib/links";

const people: PersonLite[] = [
  { id: "p-elodie", name: "Élodie Martin", relations: [{ name: "Tom", type: "en couple avec" }] },
  { id: "p-tom", name: "Tom", relations: [{ name: "élodie martin", type: "en couple avec" }] },
  { id: "p-pierre", name: "Pierre" },
];
const notes: NoteLite[] = [
  { id: "n-idees", title: "Idées cadeaux", text: "Liste" },
  { id: "n-exam", title: null, text: "# Examen d'allemand\nRéviser le chapitre 4" },
];

describe("normalize et noteTitle", () => {
  it("retire accents, casse et espaces en trop", () => {
    expect(normalize("  Élodie   MÜLLER ")).toBe("elodie muller");
  });

  it("prend le titre, sinon la première ligne non vide sans # ni crochets", () => {
    expect(noteTitle({ title: "Voyage", text: "x" })).toBe("Voyage");
    expect(noteTitle({ title: null, text: "\n\n## Repas avec [[Tom]] et [[Élodie Martin|Élo]]\nsuite" })).toBe("Repas avec Tom et Élo");
    expect(noteTitle({ title: "  ", text: "" })).toBe("Sans titre");
    expect(noteTitle({ title: null, text: "a".repeat(120) })).toHaveLength(80);
  });
});

describe("extractWikiLinks", () => {
  it("trouve les cibles, les alias et ignore les doublons", () => {
    expect(extractWikiLinks("Voir [[Tom]], [[Idées cadeaux|les idées]] et encore [[tom]].")).toEqual([
      { target: "Tom", alias: null },
      { target: "Idées cadeaux", alias: "les idées" },
    ]);
  });

  it("ignore les crochets vides et les sections", () => {
    expect(extractWikiLinks("[[ ]] [[Examen#Révisions]] [[a\nb]]")).toEqual([{ target: "Examen", alias: null }]);
  });
});

describe("resolveTarget", () => {
  it("résout une personne sans tenir compte des accents ni de la casse", () => {
    expect(resolveTarget("elodie martin", people, notes)).toEqual({ type: "person", id: "p-elodie" });
    expect(resolveTarget("ÉLODIE", people, notes)).toEqual({ type: "person", id: "p-elodie" });
  });

  it("résout une note par son titre, même déduit de la première ligne", () => {
    expect(resolveTarget("idees cadeaux", people, notes)).toEqual({ type: "note", id: "n-idees" });
    expect(resolveTarget("Examen d'allemand", people, notes)).toEqual({ type: "note", id: "n-exam" });
  });

  it("renvoie null si rien ne correspond", () => {
    expect(resolveTarget("Vacances", people, notes)).toBeNull();
  });
});

describe("detectMentions", () => {
  it("relie les prénoms exacts en mot entier", () => {
    expect(detectMentions("Ciné avec Tom et Élodie demain", people)).toEqual(["p-elodie", "p-tom"]);
  });

  it("ignore la mauvaise casse et les mots qui contiennent le prénom", () => {
    expect(detectMentions("Une pierre dans Tomate et Pierres", people)).toEqual([]);
  });

  it("n'utilise un prénom partagé que si le nom complet est écrit", () => {
    const twins: PersonLite[] = [
      { id: "a", name: "Léa Dubois" },
      { id: "b", name: "Léa Favre" },
    ];
    expect(detectMentions("Vu Léa hier", twins)).toEqual([]);
    expect(detectMentions("Vu Léa Favre hier", twins)).toEqual(["b"]);
  });
});

describe("planLinks", () => {
  it("combine liens, mentions, et notes à créer, sans doublon ni lien vers soi-même", () => {
    const plan = planLinks(
      { id: "n-idees", text: "[[Idées cadeaux]] pour [[Tom|mon chéri]] : demander à Tom et Pierre. Voir [[Vacances 2027]]" },
      people,
      notes,
    );
    expect(plan.targets).toEqual([
      { type: "person", id: "p-tom" },
      { type: "person", id: "p-pierre" },
    ]);
    expect(plan.missing).toEqual(["Vacances 2027"]);
  });
});

describe("buildGraph", () => {
  it("construit nœuds, arêtes et poids, une seule arête par relation", () => {
    const g = buildGraph(people, notes, [
      { from_type: "note", from_id: "n-exam", to_type: "person", to_id: "p-tom" },
      { from_type: "note", from_id: "n-exam", to_type: "note", to_id: "n-idees" },
      { from_type: "note", from_id: "n-exam", to_type: "note", to_id: "n-disparue" },
    ]);
    expect(g.edges).toEqual([
      { from: "n-exam", to: "p-tom", kind: "link" },
      { from: "n-exam", to: "n-idees", kind: "link" },
      { from: "p-elodie", to: "p-tom", kind: "relation" },
    ]);
    const weight = Object.fromEntries(g.nodes.map((n) => [n.id, n.weight]));
    expect(weight).toEqual({ "p-elodie": 1, "p-tom": 2, "p-pierre": 0, "n-idees": 1, "n-exam": 2 });
    expect(g.nodes.find((n) => n.id === "n-exam")).toMatchObject({ type: "note", label: "Examen d'allemand" });
  });
});
