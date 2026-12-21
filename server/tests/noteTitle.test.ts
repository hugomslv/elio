import { describe, expect, it } from "vitest";
import { deducedTitle, nextTitle, noteTitle, resolveTarget } from "@/lib/links";

describe("deducedTitle", () => {
  it("prend la première ligne non vide, sans # ni crochets", () => {
    expect(deducedTitle("\n\n## Repas avec [[Tom]] et [[Élodie Martin|Élo]]\nsuite")).toBe("Repas avec Tom et Élo");
    expect(deducedTitle("\r\n  Ligne windows\r\nsuite")).toBe("Ligne windows");
    expect(deducedTitle("a".repeat(120))).toBe(`${"a".repeat(79)}…`);
    // Compté en caractères comme char_length en SQL (migration 007) : 😀 vaut 1, pas 2.
    expect(deducedTitle("😀".repeat(80))).toBe("😀".repeat(80));
    expect(deducedTitle("😀".repeat(81))).toBe(`${"😀".repeat(79)}…`);
  });
  it("renvoie null quand il n'y a rien à afficher", () => {
    expect(deducedTitle("")).toBeNull();
    expect(deducedTitle(" \n\t\n")).toBeNull();
    expect(deducedTitle("#\n")).toBeNull();
  });
  it("noteTitle se contente du titre stocké, sans le texte", () => {
    expect(noteTitle({ title: "Courses" })).toBe("Courses");
    expect(noteTitle({ title: null })).toBe("Sans titre");
    expect(resolveTarget("courses", [], [{ id: "n1", title: "Courses" }])).toEqual({ type: "note", id: "n1" });
  });
});

describe("nextTitle", () => {
  const deduced = { title: "Courses", text: "Courses\nlait" };
  const chosen = { title: "Liste du samedi", text: "Courses\nlait" };

  it("un titre déduit suit la première ligne quand le texte change", () => {
    expect(nextTitle(deduced, { text: "Courses Migros\nlait" })).toBe("Courses Migros");
    expect(nextTitle({ title: null, text: "" }, { text: "Idée\nsuite" })).toBe("Idée");
    expect(nextTitle(deduced, { text: "" })).toBeNull();
  });
  it("un titre choisi à la main ne bouge pas", () => {
    expect(nextTitle(chosen, { text: "Autre chose" })).toBe("Liste du samedi");
    // Une note vide créée par un lien [[...]] garde son titre quand on la remplit.
    expect(nextTitle({ title: "Pierre", text: "" }, { text: "Rencontré au cours" })).toBe("Pierre");
  });
  it("renvoyer le titre actuel avec le texte ne le fige pas", () => {
    expect(nextTitle(deduced, { title: "Courses", text: "Pharmacie" })).toBe("Pharmacie");
    expect(nextTitle(chosen, { title: " Liste du samedi ", text: "Pharmacie" })).toBe("Liste du samedi");
  });
  it("un nouveau titre est gardé ; un titre vidé est remplacé par le titre déduit", () => {
    expect(nextTitle(deduced, { title: "  Marché  " })).toBe("Marché");
    expect(nextTitle(chosen, { title: null })).toBe("Courses");
    expect(nextTitle(chosen, { title: "", text: "## Pharmacie" })).toBe("Pharmacie");
  });
});
