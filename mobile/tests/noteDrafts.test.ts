import { describe, expect, it } from "vitest";
import { afterFlush, draftIdsOf, draftKey, draftToRestore, isBlankDraft, parseDraft } from "../lib/noteDraftLogic";

const server = { title: "Courses", text: "lait" };

describe("parseDraft", () => {
  it("relit un brouillon enregistré, et ignore le reste", () => {
    expect(parseDraft(JSON.stringify({ title: "A", text: "b", extra: 1 }))).toEqual({ title: "A", text: "b" });
    expect(parseDraft(null)).toBeNull();
    expect(parseDraft("{abîmé")).toBeNull();
    expect(parseDraft(JSON.stringify({ title: 3, text: "b" }))).toBeNull();
  });

  it("une clé par compte et par note", () => {
    expect(draftKey("userA", "n1")).toBe("elio.noteDraft.userA.n1");
  });
});

describe("draftIdsOf", () => {
  const keys = [draftKey("userA", "n1"), draftKey("userA", "n2"), draftKey("userB", "n3"), "elio.noteDraft.n4", "elio.onboardingDone"];

  it("ne rend que les brouillons du compte connecté", () => {
    expect(draftIdsOf(keys, "userA")).toEqual(["n1", "n2"]);
    expect(draftIdsOf(keys, "userB")).toEqual(["n3"]);
  });

  it("un autre compte ne voit pas le brouillon de A, que A retrouve en revenant", () => {
    expect(draftIdsOf(keys, "userC")).toEqual([]);
    expect(draftIdsOf(keys, "userA")).toContain("n1");
  });
});

describe("draftToRestore", () => {
  it("reprend les frappes que le serveur n'a pas reçues", () => {
    expect(draftToRestore(server, { title: "Courses", text: "lait, pain" })).toEqual({ title: "Courses", text: "lait, pain" });
  });

  it("rien à reprendre sans brouillon, ou s'il est déjà enregistré", () => {
    expect(draftToRestore(server, null)).toBeNull();
    expect(draftToRestore(server, { ...server })).toBeNull();
  });

  it("un brouillon vide n'efface jamais une note qui a du contenu", () => {
    expect(draftToRestore(server, { title: " ", text: "\n" })).toBeNull();
  });
});

describe("afterFlush", () => {
  const draft = { title: "", text: "Idée cadeau pour Maya" };

  it("oublie le brouillon une fois reçu", () => {
    expect(afterFlush(draft, "ok")).toBe("drop");
  });

  it("note supprimée entre-temps : recréée si le brouillon a du contenu, sinon oubliée", () => {
    expect(afterFlush(draft, 404)).toBe("create");
    expect(afterFlush({ title: "", text: "  " }, 404)).toBe("drop");
  });

  it("garde le brouillon tant que le serveur peut encore le prendre", () => {
    for (const status of [0, 401, 402, 429, 500, 503]) expect(afterFlush(draft, status)).toBe("keep");
  });

  it("oublie un brouillon que le serveur refusera toujours", () => {
    for (const status of [400, 413, 422]) expect(afterFlush(draft, status)).toBe("drop");
  });
});

describe("isBlankDraft", () => {
  it("vide = ni titre ni texte", () => {
    expect(isBlankDraft({ title: "", text: " \n" })).toBe(true);
    expect(isBlankDraft({ title: "Titre", text: "" })).toBe(false);
  });
});
