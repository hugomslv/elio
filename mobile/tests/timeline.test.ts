import { describe, expect, it } from "vitest";
import { buildTimeline, progress, withTaskDone } from "../lib/timeline";
import type { TodayPlan } from "../lib/types";

const plan: TodayPlan = {
  date: "2026-12-21",
  googleConnected: true,
  events: [
    { title: "Maths", time: "08:15", end: "10:00", kind: "school" },
    { title: "Dentiste", time: "14:00", end: "14:30", kind: "fixed" },
  ],
  tasks: [
    { id: "a", title: "Réviser", time: "10:30", durationMin: 60, done: false },
    { id: "b", title: "Appeler Léa", time: "14:00", durationMin: 15, done: true },
    { id: "c", title: "Courses", time: "07:30", durationMin: 30, done: false },
  ],
};

describe("buildTimeline", () => {
  it("mêle rendez-vous et tâches dans l'ordre des heures", () => {
    expect(buildTimeline(plan).map((i) => i.title)).toEqual(["Courses", "Maths", "Réviser", "Dentiste", "Appeler Léa"]);
  });

  it("met le rendez-vous avant la tâche à heure égale, et des clés uniques", () => {
    const items = buildTimeline(plan);
    const at14 = items.filter((i) => i.time === "14:00");
    expect(at14.map((i) => i.type)).toEqual(["event", "task"]);
    expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
  });

  it("renvoie une liste vide pour une journée vide", () => {
    expect(buildTimeline({ events: [], tasks: [] })).toEqual([]);
  });
});

describe("progress et withTaskDone", () => {
  it("compte les tâches faites", () => {
    expect(progress(plan.tasks)).toEqual({ done: 1, total: 3, ratio: 1 / 3 });
    expect(progress([])).toEqual({ done: 0, total: 0, ratio: 0 });
  });

  it("coche sans modifier le plan d'origine", () => {
    const next = withTaskDone(plan, "a", true);
    expect(next.tasks.find((t) => t.id === "a")?.done).toBe(true);
    expect(plan.tasks.find((t) => t.id === "a")?.done).toBe(false);
  });
});
