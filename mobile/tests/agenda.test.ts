import { describe, expect, it } from "vitest";
import { addDaysIso, agendaChange, assignLanes, blockFrame, blockText, dayHeader, endHours, hourWindow, isoWeek, mondayOf, planBars, shortDay, syncLabel, weekLabel } from "../lib/agenda";

describe("semaines", () => {
  it("trouve le lundi de la semaine", () => {
    expect(mondayOf("2027-01-14")).toBe("2027-01-11");
    expect(mondayOf("2027-01-11")).toBe("2027-01-11");
    expect(mondayOf("2027-01-17")).toBe("2027-01-11"); // dimanche
    expect(mondayOf("2027-01-01")).toBe("2026-12-28");
  });
  it("ajoute des jours en passant les mois et années", () => {
    expect(addDaysIso("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDaysIso("2027-03-01", -1)).toBe("2027-02-28");
  });
  it("donne le numéro de semaine ISO", () => {
    expect(isoWeek("2027-01-11")).toBe(2);
    expect(isoWeek("2027-01-01")).toBe(53);
    expect(isoWeek("2026-12-21")).toBe(52);
  });
  it("écrit la semaine et les jours", () => {
    expect(weekLabel("2027-01-11")).toBe("11 — 17 janv.");
    expect(weekLabel("2026-12-28")).toBe("28 déc. — 3 janv.");
    expect(dayHeader("2027-01-11")).toEqual({ letter: "L", day: 11 });
    expect(dayHeader("2027-01-17")).toEqual({ letter: "D", day: 17 });
    expect(shortDay("2027-01-14")).toBe("Jeu. 14 janv.");
  });
});

describe("projets de la semaine", () => {
  const plan = { id: "p1", title: "Vacances de mars", confirmed: false, people: [], noteId: "n1" };
  it("fait une seule barre par projet, sur les colonnes qu'il couvre", () => {
    const days = ["2027-03-01", "2027-03-02", "2027-03-03", "2027-03-04"].map((date, i) => ({ date, events: [], tasks: [], ...(i > 0 && i < 3 ? { plans: [plan] } : {}) }));
    expect(planBars(days)).toEqual([{ ...plan, from: 1, to: 2 }]);
    expect(planBars(days.slice(3))).toEqual([]);
  });
});

describe("grille", () => {
  const day = (events: { time: string; end: string }[], tasks: { time: string; durationMin: number }[] = []) => ({
    date: "2027-01-11",
    events: events.map((e) => ({ ...e, title: "x", kind: "fixed" as const })),
    tasks: tasks.map((t, i) => ({ ...t, id: String(i), title: "t", done: false })),
  });

  it("affiche 8 h – 22 h par défaut et s'élargit pour tout montrer", () => {
    expect(hourWindow([])).toEqual({ from: 8, to: 22 });
    expect(hourWindow([day([{ time: "07:30", end: "09:00" }], [{ time: "22:30", durationMin: 45 }])])).toEqual({ from: 7, to: 24 });
    expect(hourWindow([day([{ time: "20:00", end: "24:00" }])])).toEqual({ from: 8, to: 24 });
  });

  it("place un bloc et garde une hauteur lisible", () => {
    const w = { from: 8, to: 22 };
    expect(blockFrame("10:00", 12, w, 20)).toEqual({ top: 40, height: 40 });
    expect(blockFrame("10:00", 10.25, w, 20)).toEqual({ top: 40, height: 18 });
    expect(blockFrame("07:00", 9, w, 20)).toEqual({ top: 0, height: 20 });
  });

  it("calcule la fin d'un rendez-vous ou d'une tâche", () => {
    expect(endHours({ title: "x", time: "20:00", end: "24:00", kind: "fixed" })).toBe(24);
    expect(endHours({ id: "1", title: "t", time: "13:30", durationMin: 90, done: false })).toBe(15);
  });
});

describe("blockText", () => {
  it("ne compte que les lignes entières", () => {
    expect(blockText(21)).toEqual({ lines: 1, padding: 4 }); // 1 h
    expect(blockText(33)).toEqual({ lines: 2, padding: 4 }); // 1 h 30
    expect(blockText(45)).toEqual({ lines: 3, padding: 4 }); // 2 h
  });
  it("réduit la marge d'un bloc court au lieu de couper son titre", () => {
    expect(blockText(15)).toEqual({ lines: 1, padding: 1 });
    expect(blockText(10)).toEqual({ lines: 1, padding: 0 });
  });
});

describe("assignLanes", () => {
  it("laisse toute la largeur aux blocs seuls", () => {
    const r = assignLanes([
      { id: "a", start: 8, end: 10 },
      { id: "b", start: 10, end: 12 },
    ]);
    expect(r.map((x) => [x.id, x.lane, x.lanes])).toEqual([
      ["a", 0, 1],
      ["b", 0, 1],
    ]);
  });
  it("met côte à côte ce qui se chevauche, et réutilise une colonne libérée", () => {
    const r = assignLanes([
      { id: "travail", start: 8, end: 17 },
      { id: "cours", start: 8, end: 12 },
      { id: "dossier", start: 14, end: 16 },
      { id: "gym", start: 18, end: 20 },
    ]);
    expect(r.map((x) => [x.id, x.lane, x.lanes])).toEqual([
      ["travail", 0, 2],
      ["cours", 1, 2],
      ["dossier", 1, 2],
      ["gym", 0, 1],
    ]);
  });
});

describe("syncLabel", () => {
  it("liste les sources reliées", () => {
    expect(syncLabel([])).toBeNull();
    expect(syncLabel(["Google"])).toBe("Synchronisé avec Google");
    expect(syncLabel(["Google", "Apple", "HyperPlanning"])).toBe("Synchronisé avec Google, Apple et HyperPlanning");
  });
});

describe("mot d'Elio sous la grille", () => {
  const elio = (id: string, kinds: string[]) => ({ id, from: "elio", saved: kinds.map((kind) => ({ kind })) });
  it("montre la dernière réponse qui a rangé un rendez-vous ou une tâche", () => {
    const m = elio("2", ["event"]);
    expect(agendaChange([elio("1", ["task"]), { id: "x", from: "me" }, m], null)).toBe(m);
    expect(agendaChange([elio("1", ["task"])], null)?.id).toBe("1");
  });
  it("ignore une réponse plus ancienne quand la dernière n'a rien changé à l'agenda", () => {
    expect(agendaChange([elio("1", ["event"]), elio("2", ["note", "person"])], null)).toBeNull();
    expect(agendaChange([elio("1", ["event"]), { id: "3", from: "elio" }], null)).toBeNull();
  });
  it("ne revient pas après « Parfait »", () => {
    expect(agendaChange([elio("1", ["event"])], "1")).toBeNull();
    expect(agendaChange([], null)).toBeNull();
  });
});
