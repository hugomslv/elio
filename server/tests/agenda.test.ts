import { describe, expect, it } from "vitest";
import { agendaDays, parseAgendaQuery } from "@/lib/agenda";
import type { TaskRow } from "@/lib/db";
import type { Busy } from "@/lib/planner";
import { localToMs } from "@/lib/time";

const TZ = "Europe/Zurich";
const at = (date: string, time: string) => localToMs(date, time, TZ);

const task = (id: string, start: string | null, status: TaskRow["status"] = "todo"): TaskRow => ({
  id,
  title: `Tâche ${id}`,
  duration_min: 60,
  deadline: null,
  earliest: null,
  priority: 1,
  status,
  school_ok: false,
  postpone_count: 0,
  scheduled_start: start,
  scheduled_end: null,
  gcal_event_id: null,
});

describe("agendaDays", () => {
  it("range rendez-vous et tâches par jour, en heure locale", () => {
    const busy: Busy[] = [
      { id: "c1", title: "Réseaux", kind: "school", start: at("2027-01-11", "08:15"), end: at("2027-01-11", "12:00") },
      { id: "g1", title: "Gym", kind: "fixed", start: at("2027-01-12", "18:00"), end: at("2027-01-12", "20:00") },
    ];
    const tasks = [task("t1", new Date(at("2027-01-11", "20:30")).toISOString()), task("t2", null)];
    const days = agendaDays("2027-01-11", 3, TZ, busy, tasks);
    expect(days.map((d) => d.date)).toEqual(["2027-01-11", "2027-01-12", "2027-01-13"]);
    expect(days[0].events).toEqual([{ title: "Réseaux", time: "08:15", end: "12:00", kind: "school" }]);
    expect(days[0].tasks).toEqual([{ id: "t1", title: "Tâche t1", time: "20:30", durationMin: 60, done: false, movedByElio: false, from: null }]);
    expect(days[1].events[0].title).toBe("Gym");
    expect(days[2]).toEqual({ date: "2027-01-13", events: [], tasks: [] });
  });

  it("coupe un rendez-vous sur plusieurs jours à minuit", () => {
    const busy: Busy[] = [
      { id: "x", title: "Camp", kind: "fixed", start: at("2027-01-11", "20:00"), end: at("2027-01-12", "10:00") },
    ];
    const [d1, d2] = agendaDays("2027-01-11", 2, TZ, busy, []);
    expect(d1.events[0]).toMatchObject({ time: "20:00", end: "24:00" });
    expect(d2.events[0]).toMatchObject({ time: "00:00", end: "10:00" });
  });

  it("ignore la copie Google d'une tâche d'Elio et garde les tâches faites", () => {
    const start = at("2027-01-11", "14:00");
    const busy: Busy[] = [{ id: "t1", title: "Tâche t1", kind: "flexible", start, end: start + 3_600_000 }];
    const [d] = agendaDays("2027-01-11", 1, TZ, busy, [task("t1", new Date(start).toISOString(), "done")]);
    expect(d.events).toEqual([]);
    expect(d.tasks[0]).toMatchObject({ id: "t1", done: true });
  });
});

describe("agendaDays : tâches reportées par Elio (ELIO-58)", () => {
  it("marque une tâche reportée par le soir et donne son jour d'origine", () => {
    const moved = { ...task("t1", new Date(at("2027-01-14", "17:00")).toISOString()), postpone_count: 1, earliest: "2027-01-13" };
    const [day] = agendaDays("2027-01-14", 1, TZ, [], [moved]);
    expect(day.tasks[0]).toMatchObject({ movedByElio: true, from: "2027-01-13" });
  });
});

describe("parseAgendaQuery", () => {
  const url = (q: string) => `https://elio.test/api/agenda${q}`;
  it("part d'aujourd'hui sur 7 jours par défaut", () => {
    expect(parseAgendaQuery(url(""), "2027-01-11")).toEqual({ start: "2027-01-11", days: 7 });
  });
  it("lit la date et le nombre de jours", () => {
    expect(parseAgendaQuery(url("?start=2027-02-01&days=1"), "2027-01-11")).toEqual({ start: "2027-02-01", days: 1 });
  });
  it("refuse une date ou une durée invalide", () => {
    expect(() => parseAgendaQuery(url("?start=demain"), "2027-01-11")).toThrow("Date de début invalide.");
    expect(() => parseAgendaQuery(url("?start=2027-02-31"), "2027-01-11")).toThrow("Date de début invalide.");
    expect(() => parseAgendaQuery(url("?days=30"), "2027-01-11")).toThrow();
    expect(() => parseAgendaQuery(url("?days=0"), "2027-01-11")).toThrow();
  });
});
