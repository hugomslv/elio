import { describe, expect, it } from "vitest";
import { cleanTags, cleanTitle, finishVoiceNote, keepKnownLinks, VoiceNoteBody, voiceContext } from "@/lib/voiceNote";

const people = [
  { id: "p1", name: "Maya Rossi" },
  { id: "p2", name: "Neil" },
];
const notes = [
  { id: "n1", title: "Vacances au Tessin" },
  { id: "n2", title: null, text: "" },
];

describe("keepKnownLinks", () => {
  it("garde les liens vers ce qui existe (nom complet, prénom unique, titre de note)", () => {
    const text = "Avec [[Maya Rossi]], [[Neil]] et [[Maya|ma sœur]] pour [[vacances au tessin]].";
    expect(keepKnownLinks(text, people, notes)).toBe(text);
  });
  it("transforme en texte les liens inventés, avec leur alias", () => {
    expect(keepKnownLinks("Voir [[Projet secret]] et [[Paul|mon cousin]].", people, notes)).toBe("Voir Projet secret et mon cousin.");
  });
});

describe("nettoyage", () => {
  it("tags en minuscules, sans #, sans doublon, 5 au plus", () => {
    expect(cleanTags(["#Idée", "idée", " Cours ", "", "a".repeat(31), "b", "c", "d", "e"])).toEqual(["idée", "cours", "b", "c", "d"]);
  });
  it("titre sur une ligne, sans guillemets, 80 caractères, sinon déduit du texte", () => {
    expect(cleanTitle(" « Cadeau pour Maya » ", "x")).toBe("Cadeau pour Maya");
    expect(cleanTitle("  ", "Première ligne\nsuite")).toBe("Première ligne");
    expect([...cleanTitle("t".repeat(100), "x")!]).toHaveLength(80);
  });
  it("note utilisable, ou null si Claude n'a rien rendu", () => {
    expect(finishVoiceNote({ title: "Week-end", text: "Partir avec [[Neil]] et [[Inconnu]]", tags: ["Voyage"] }, people, notes)).toEqual({
      title: "Week-end",
      text: "Partir avec [[Neil]] et Inconnu",
      tags: ["voyage"],
    });
    expect(finishVoiceNote({ title: "x", text: "   ", tags: [] }, people, notes)).toBeNull();
    expect(finishVoiceNote({ title: "x", text: "a".repeat(20_001), tags: [] }, people, notes)).toBeNull();
  });
});

describe("voiceContext et corps de requête", () => {
  it("liste les noms connus, sans les notes sans titre", () => {
    expect(voiceContext(people, notes)).toBe("Personnes :\n- Maya Rossi\n- Neil\n\nNotes :\n- Vacances au Tessin");
    expect(voiceContext([], [])).toBe("Personnes :\n(aucune)\n\nNotes :\n(aucune)");
  });
  it("refuse un texte vide ou trop long", () => {
    expect(VoiceNoteBody.safeParse({ text: "  " }).success).toBe(false);
    expect(VoiceNoteBody.safeParse({ text: "x".repeat(10_001) }).success).toBe(false);
    expect(VoiceNoteBody.safeParse({ text: " ok " }).data).toEqual({ text: "ok" });
  });
});
