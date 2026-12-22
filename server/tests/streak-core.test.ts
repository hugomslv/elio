import { describe, expect, it } from "vitest";
import { computeStreak, isoWeekday, type StreakInput } from "@/lib/streak-core";
import { addDays } from "@/lib/time";

const run = (o: Partial<StreakInput> & { today: string; done: string[] }) => computeStreak({ leftover: new Map(), openToday: false, ...o });
const range = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i));
const missed = (...days: string[]) => new Map(days.map((d) => [d, false]));

describe("computeStreak", () => {
  it("compte neuf : tout à zéro, deux jokers", () => {
    expect(run({ today: "2027-01-12", done: [] })).toMatchObject({ current: 0, best: 0, total: 0, jokers: 2, heldToday: false, broken: null, days: {} });
  });

  it("une tâche cochée tient le jour ; il est parfait s'il ne reste rien", () => {
    const base = { today: "2027-01-12", done: ["2027-01-12"] };
    expect(run({ ...base, openToday: true })).toMatchObject({ current: 1, heldToday: true, perfectToday: false, days: { "2027-01-12": "held" } });
    expect(run(base)).toMatchObject({ perfectToday: true, days: { "2027-01-12": "perfect" } });
  });

  it("aujourd'hui pas encore tenu ne casse rien", () => {
    expect(run({ today: "2027-01-12", done: range("2027-01-10", 2), openToday: true })).toMatchObject({ current: 2, jokers: 2, heldToday: false });
  });

  it("avant 4 h du matin, la veille n'est pas encore jugée", () => {
    const base = { today: "2027-01-12", done: ["2027-01-10"], leftover: missed("2027-01-11") };
    expect(run({ ...base, graceDay: "2027-01-11" })).toMatchObject({ current: 1, jokers: 2, broken: null });
    expect(run(base)).toMatchObject({ current: 1, jokers: 1 });
  });

  it("après le bilan du soir, dit que la série est en jeu, sauf jour tenu ou de repos", () => {
    const base = { today: "2027-01-12", done: ["2027-01-11"], leftover: missed("2027-01-12") };
    expect(run(base).leftoverToday).toBe(true);
    expect(run({ ...base, done: ["2027-01-12"] }).leftoverToday).toBe(false);
    expect(run({ ...base, leftover: new Map([["2027-01-12", true]]) }).leftoverToday).toBe(false);
  });

  it("jour de repos ou sans tâche : neutre", () => {
    const s = run({ today: "2027-01-12", done: ["2027-01-08", "2027-01-11"], leftover: new Map([["2027-01-10", true]]) });
    expect(s).toMatchObject({ current: 2, jokers: 2 });
    expect(Object.keys(s.days)).toEqual(["2027-01-08", "2027-01-11"]);
  });

  it("un jour tenu avec des tâches reportées reste tenu", () => {
    const s = run({ today: "2027-01-12", done: range("2027-01-10", 3), leftover: missed("2027-01-11") });
    expect(s).toMatchObject({ current: 3, jokers: 2, days: { "2027-01-10": "perfect", "2027-01-11": "held" } });
  });

  it("les jokers se posent seuls, puis la série s'arrête ; record et total restent", () => {
    const done = range("2027-01-01", 5);
    const two = run({ today: "2027-01-08", done, leftover: missed("2027-01-06", "2027-01-07") });
    expect(two).toMatchObject({ current: 5, jokers: 0, broken: null, days: { "2027-01-06": "joker", "2027-01-07": "joker" } });
    const three = run({ today: "2027-01-09", done, leftover: missed("2027-01-06", "2027-01-07", "2027-01-08") });
    expect(three).toMatchObject({ current: 0, best: 5, total: 5, jokers: 2, broken: { length: 5, day: "2027-01-08" } });
    // Des jours manqués sans série en cours ne consomment pas les jokers neufs.
    const more = run({ today: "2027-01-11", done, leftover: missed("2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09") });
    expect(more).toMatchObject({ jokers: 2, broken: { length: 5, day: "2027-01-08" } });
    const again = run({ today: "2027-01-11", done: [...done, "2027-01-11"], leftover: missed("2027-01-06", "2027-01-07", "2027-01-08") });
    expect(again).toMatchObject({ current: 1, best: 5, total: 6, broken: null });
  });

  it("7 jours d'affilée rendent un joker, sans dépasser le maximum", () => {
    const leftover = missed("2027-01-02");
    const done = ["2027-01-01", ...range("2027-01-03", 6)];
    expect(run({ today: "2027-01-07", done: done.slice(0, 6), leftover })).toMatchObject({ current: 6, jokers: 1 });
    expect(run({ today: "2027-01-08", done, leftover })).toMatchObject({ current: 7, jokers: 2 });
    expect(run({ today: "2027-01-14", done: range("2027-01-01", 14) })).toMatchObject({ current: 14, jokers: 2 });
  });

  it("ne renvoie que les jours du mois en cours et ignore le futur", () => {
    const s = run({ today: "2027-01-01", done: ["2026-12-31", "2027-01-01", "2027-01-02"] });
    expect(s).toMatchObject({ current: 2, total: 2 });
    expect(Object.keys(s.days)).toEqual(["2027-01-01"]);
  });

  it("isoWeekday : lundi 1, dimanche 7", () => {
    expect([isoWeekday("2027-01-11"), isoWeekday("2027-01-10")]).toEqual([1, 7]);
  });
});
