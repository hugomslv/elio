import { describe, expect, it } from "vitest";
import {
  celebrationFor,
  celebrationText,
  easiestTask,
  formProgress,
  jokerHint,
  monthCells,
  orbitFill,
  orbitLeft,
  shouldOfferRestart,
  streakHint,
  toggleRestDay,
} from "../lib/streak";
import { profilePatch } from "../lib/onboarding";
import type { PlanTask, Streak } from "../lib/types";

const streak = (o: Partial<Streak> = {}): Streak => ({
  today: "2027-01-12", current: 12, best: 19, total: 38, jokers: 1, maxJokers: 2, heldToday: true, perfectToday: false, broken: null, days: {}, ...o,
});

describe("série dans l'app", () => {
  it("forme d'Elio et chemin vers la suivante", () => {
    expect(formProgress(0)).toMatchObject({ form: { name: "Étincelle" }, next: { name: "Orbite" }, left: 7, ratio: 0 });
    expect(formProgress(6)).toMatchObject({ form: { level: 1 }, left: 1 });
    expect(formProgress(7)).toMatchObject({ form: { level: 2 }, next: { name: "Lune" }, left: 23 });
    expect(formProgress(38)).toMatchObject({ form: { name: "Lune" }, next: { name: "Système" }, left: 62, ratio: 0.38 });
    expect(formProgress(400)).toMatchObject({ form: { name: "Galaxie" }, next: null, ratio: 1 });
  });

  it("orbite : pleine le jour où elle se boucle, puis elle repart", () => {
    expect([0, 1, 6, 7, 8, 12, 14].map(orbitFill)).toEqual([0, 1, 6, 7, 1, 5, 7]);
    expect([0, 6, 7, 12].map(orbitLeft)).toEqual([7, 1, 7, 2]);
  });

  it("phrases d'Aujourd'hui et des jokers", () => {
    expect(streakHint(streak({ perfectToday: true }), 0)).toMatch(/parfaite/);
    expect(streakHint(streak(), 2)).toMatch(/bonus/);
    expect(streakHint(streak({ heldToday: false }), 2)).toMatch(/Coche une tâche/);
    expect(streakHint(streak({ heldToday: false }), 0)).toMatch(/ne bouge pas/);
    expect(streakHint(streak({ heldToday: false, leftoverToday: true }), 0)).toMatch(/avant de dormir/);
    expect(streakHint(streak({ heldToday: false, current: 0 }), 0)).toMatch(/commence/);
    expect(jokerHint(streak())).toMatch(/dans 2 jours\.$/);
    expect(jokerHint(streak({ current: 13 }))).toMatch(/dans 1 jour\.$/);
    expect(jokerHint(streak({ jokers: 2 }))).toMatch(/Tu les as tous/);
  });

  it("fête un changement, jamais un état déjà atteint ou inconnu", () => {
    const before = streak({ heldToday: false, current: 11 });
    expect(celebrationFor(before, streak())).toBe("held");
    expect(celebrationFor(before, streak({ perfectToday: true }))).toBe("perfect");
    expect(celebrationFor(streak(), streak({ perfectToday: true }))).toBe("perfect");
    expect(celebrationFor(streak(), streak())).toBeNull();
    expect(celebrationFor(null, streak())).toBeNull();
    expect(celebrationFor(streak({ today: "2027-01-11", heldToday: true }), streak())).toBe("held"); // la veille ne compte pas
  });

  it("texte de la fête", () => {
    expect(celebrationText({ kind: "held", streak: streak() })).toEqual({
      eyebrow: "Jour tenu", title: "12 jours d'affilée", body: "Plus que 2 jours pour boucler ton orbite et récupérer un joker.",
    });
    expect(celebrationText({ kind: "held", streak: streak({ current: 14 }) }).body).toMatch(/bouclée/);
    expect(celebrationText({ kind: "held", streak: streak({ current: 1, jokers: 2 }) })).toMatchObject({ title: "C'est parti !", body: "Plus que 6 jours pour boucler ton orbite." });
    expect(celebrationText({ kind: "perfect", streak: streak() }).body).toMatch(/^12 jours d'affilée\. /);
  });

  it("mois : commence au bon jour de la semaine et porte les statuts", () => {
    const cells = monthCells("2027-01-12", { "2027-01-02": "perfect", "2027-01-06": "joker" });
    expect(cells.slice(0, 5)).toEqual([null, null, null, null, { day: 1, status: null, today: false }]); // vendredi
    expect(cells).toHaveLength(4 + 31);
    expect(cells[5]).toMatchObject({ day: 2, status: "perfect" });
    expect(cells.find((c) => c?.today)?.day).toBe(12);
    expect(monthCells("2027-02-01", {})).toHaveLength(28); // février 2027 commence un lundi
  });

  it("jours de repos : au moins un jour actif", () => {
    expect(toggleRestDay([7], 6)).toEqual([6, 7]);
    expect(toggleRestDay([6, 7], 7)).toEqual([6]);
    expect(toggleRestDay([1, 2, 3, 4, 5, 6], 7)).toBeNull();
    expect(profilePatch({ restDays: [] })).toEqual({ settings: { restDays: [] } });
  });

  it("reprise : une fois par série arrêtée, et pas pour un seul jour", () => {
    const broken = { length: 12, day: "2027-01-11" };
    expect(shouldOfferRestart(streak({ current: 0, broken }), null)).toBe(true);
    expect(shouldOfferRestart(streak({ current: 0, broken }), "2027-01-11")).toBe(false);
    expect(shouldOfferRestart(streak({ current: 0, broken: { ...broken, length: 1 } }), null)).toBe(false);
    expect(shouldOfferRestart(streak(), null)).toBe(false);
    expect(shouldOfferRestart(null, null)).toBe(false);
  });

  it("la tâche la plus courte encore à faire", () => {
    const t = (id: string, durationMin: number, done = false): PlanTask => ({ id, title: id, time: "10:00", durationMin, done });
    expect(easiestTask([t("a", 30), t("b", 5, true), t("c", 10), t("d", 10)])?.id).toBe("c");
    expect(easiestTask([t("b", 5, true)])).toBeNull();
  });
});
