import { describe, expect, it } from "vitest";
import type { ChatMessage } from "../lib/chat";
import { heardCard, lastExchange } from "../lib/heard";

describe("heardCard", () => {
  it("sépare le titre, la date et l'heure d'un rendez-vous", () => {
    expect(heardCard({ kind: "event", label: "Exam de maths, 18.1 à 08:00" })).toEqual({
      icon: "cal",
      tone: "school",
      title: "Exam de maths",
      detail: "18.1 · 08:00",
    });
  });

  it("garde une virgule dans le titre", () => {
    expect(heardCard({ kind: "event", label: "Dentiste, contrôle, 3.2 à 14:00" }).title).toBe("Dentiste, contrôle");
  });

  it("met l'échéance d'une tâche en détail", () => {
    expect(heardCard({ kind: "task", label: "Réviser les maths (avant le 18.1)" })).toEqual({
      icon: "clock",
      tone: "accent",
      title: "Réviser les maths",
      detail: "Dans ta to-do · avant le 18.1",
    });
    expect(heardCard({ kind: "task", label: "Appeler mamie" }).detail).toBe("Dans ta to-do");
  });

  it("donne un détail parlant aux proches et aux notes", () => {
    expect(heardCard({ kind: "person", label: "Maya" })).toMatchObject({ icon: "user", tone: "neutral", detail: "Retenu dans tes proches" });
    expect(heardCard({ kind: "note", label: "Idée cadeau" })).toMatchObject({ icon: "note", detail: "Ajouté à tes notes" });
  });

  it("retombe sur le libellé brut s'il n'a pas la forme attendue", () => {
    expect(heardCard({ kind: "event", label: "Soirée" })).toMatchObject({ title: "Soirée", detail: "Dans ton agenda" });
  });
});

describe("lastExchange", () => {
  const m = (id: string, from: ChatMessage["from"]): ChatMessage => ({ id, from, text: id });

  it("garde ton dernier message et ce qui l'a suivi", () => {
    const out = lastExchange([m("1", "me"), m("2", "elio"), m("3", "me"), m("4", "elio"), m("5", "notice")]);
    expect(out?.said.id).toBe("3");
    expect(out?.after.map((x) => x.id)).toEqual(["4", "5"]);
  });

  it("rien tant que tu n'as rien dit", () => {
    expect(lastExchange([])).toBeNull();
    expect(lastExchange([m("1", "notice")])).toBeNull();
  });

  it("un message pas encore répondu n'a rien après lui", () => {
    expect(lastExchange([m("1", "me")])?.after).toEqual([]);
  });
});
