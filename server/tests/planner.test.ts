import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  findSlot,
  fitsDuringSchool,
  MAX_HORIZON_DAYS,
  planningLastDay,
  resolveConflicts,
  rollover,
  searchWindow,
  type Busy,
  type FlexTask,
} from "@/lib/planner";
import { addDays, localToMs, msToLocal, humanSlot } from "@/lib/time";

const at = (date: string, time: string) => localToMs(date, time);
const local = (ms: number) => {
  const l = msToLocal(ms);
  return `${l.date} ${l.time}`;
};

const german: FlexTask = {
  id: "allemand",
  title: "Réviser l'allemand",
  durationMin: 60,
  deadline: null,
  earliest: null,
  priority: 1,
  postponeCount: 0,
  schoolOk: false,
};

describe("time", () => {
  it("convertit l'heure de Zurich en hiver et en été", () => {
    expect(new Date(at("2026-12-26", "12:00")).toISOString()).toBe("2026-12-26T11:00:00.000Z");
    expect(new Date(at("2026-07-01", "12:00")).toISOString()).toBe("2026-07-01T10:00:00.000Z");
    expect(local(at("2026-03-29", "09:30"))).toBe("2026-03-29 09:30");
  });

  it("écrit un créneau lisible en français", () => {
    expect(humanSlot(at("2026-12-27", "10:00"))).toBe("dimanche 27 décembre à 10 h");
  });
});

describe("findSlot", () => {
  const now = at("2026-12-26", "08:00");

  it("prend le premier créneau libre de la journée", () => {
    const slot = findSlot(german, [], DEFAULT_SETTINGS, now, "2026-12-26")!;
    expect(local(slot.start)).toBe("2026-12-26 08:00");
  });

  it("évite les repas, les rendez-vous et garde 15 min de marge", () => {
    const busy: Busy[] = [{ id: "cours", title: "Cours", kind: "school", start: at("2026-12-26", "08:00"), end: at("2026-12-26", "11:30") }];
    const slot = findSlot(german, busy, DEFAULT_SETTINGS, now, "2026-12-26")!;
    // 11:45-12:00 trop court, 12:00-13:00 repas -> 13:00
    expect(local(slot.start)).toBe("2026-12-26 13:00");
  });

  it("respecte la date limite et renvoie null si rien ne rentre", () => {
    const full: Busy[] = [{ id: "x", title: "Journée", kind: "fixed", start: at("2026-12-26", "06:00"), end: at("2026-12-26", "23:00") }];
    expect(findSlot({ ...german, deadline: "2026-12-26" }, full, DEFAULT_SETTINGS, now, "2026-12-26")).toBeNull();
  });
});

describe("resolveConflicts : Neil vient manger samedi midi", () => {
  it("déplace l'allemand au premier créneau libre et ne touche pas aux éléments fixes", () => {
    const today = "2026-12-26";
    const now = at(today, "09:00");
    const busy: Busy[] = [
      { id: "allemand", title: "Réviser l'allemand", kind: "flexible", start: at(today, "11:00"), end: at(today, "12:00") },
      { id: "gym", title: "Gym", kind: "fixed", start: at(today, "14:00"), end: at(today, "22:00") },
    ];
    const repas = { start: at(today, "10:30"), end: at(today, "13:30") };
    const moves = resolveConflicts(repas, busy, new Map([["allemand", german]]), DEFAULT_SETTINGS, now, today);
    expect(moves).toHaveLength(1);
    const m = moves[0];
    expect(m.kind).toBe("moved");
    // Libre entre 9 h et 10 h 15 (marge de 15 min avant le repas) : il reste le même jour.
    if (m.kind === "moved") expect(local(m.to.start)).toBe("2026-12-26 09:00");
  });

  it("demande à l'utilisateur quand la date limite est dépassée", () => {
    const today = "2026-12-26";
    const busy: Busy[] = [
      { id: "allemand", title: "Réviser l'allemand", kind: "flexible", start: at(today, "18:00"), end: at(today, "19:00") },
      { id: "soir", title: "Soirée", kind: "fixed", start: at(today, "19:00"), end: at(today, "23:00") },
    ];
    const moves = resolveConflicts(
      { start: at(today, "07:00"), end: at(today, "19:00") },
      busy,
      new Map([["allemand", { ...german, deadline: today }]]),
      DEFAULT_SETTINGS,
      at(today, "06:00"),
      today,
    );
    expect(moves[0]).toMatchObject({ kind: "needs_user", reason: "no_slot" });
  });
});

describe("rollover : bilan du soir", () => {
  it("reporte une tâche non cochée au lendemain", () => {
    const moves = rollover([german], [], DEFAULT_SETTINGS, at("2026-12-26", "21:00"), "2026-12-27");
    expect(moves[0].kind).toBe("moved");
    if (moves[0].kind === "moved") expect(local(moves[0].to.start)).toBe("2026-12-27 07:00");
  });

  it("demande quoi faire après 3 reports", () => {
    const moves = rollover([{ ...german, postponeCount: 2 }], [], DEFAULT_SETTINGS, at("2026-12-26", "21:00"), "2026-12-27");
    expect(moves[0]).toMatchObject({ kind: "needs_user", reason: "too_many_postpones" });
  });

  it("les tâches importantes passent en premier", () => {
    const busy: Busy[] = [{ id: "cours", title: "Cours", kind: "school", start: at("2026-12-27", "08:15"), end: at("2026-12-27", "22:00") }];
    const urgent = { ...german, id: "urgent", title: "Dossier", priority: 3 };
    const moves = rollover([german, urgent], busy, DEFAULT_SETTINGS, at("2026-12-26", "21:00"), "2026-12-27");
    expect(moves[0]).toMatchObject({ kind: "moved", taskId: "urgent" });
  });
});

describe("schoolTasks : petites tâches pendant les cours", () => {
  const today = "2026-12-28";
  const now = at(today, "07:00");
  const cours: Busy[] = [{ id: "cours", title: "Maths", kind: "school", start: at(today, "07:00"), end: at(today, "11:45") }];
  const vocab: FlexTask = { ...german, id: "vocab", title: "Vocabulaire", durationMin: 15, schoolOk: true };
  const small = { ...DEFAULT_SETTINGS, schoolTasks: "small" as const };

  it("par défaut, rien pendant l'école", () => {
    expect(DEFAULT_SETTINGS.schoolTasks).toBe("none");
    const slot = findSlot(vocab, cours, DEFAULT_SETTINGS, now, today)!;
    expect(local(slot.start)).toBe("2026-12-28 13:00");
  });

  it("avec « small », une tâche courte marquée schoolOk se place pendant le cours", () => {
    const slot = findSlot(vocab, cours, small, now, today)!;
    expect(local(slot.start)).toBe("2026-12-28 07:00");
  });

  it("une tâche de plus de 20 minutes reste en dehors des cours", () => {
    const long = { ...vocab, durationMin: 25 };
    expect(fitsDuringSchool(long, small)).toBe(false);
    expect(local(findSlot(long, cours, small, now, today)!.start)).toBe("2026-12-28 13:00");
  });

  it("une tâche non marquée schoolOk reste en dehors des cours", () => {
    const notOk = { ...vocab, schoolOk: false };
    expect(fitsDuringSchool(notOk, small)).toBe(false);
    expect(local(findSlot(notOk, cours, small, now, today)!.start)).toBe("2026-12-28 13:00");
  });

  it("les rendez-vous fixes et les autres tâches bloquent toujours", () => {
    const busy: Busy[] = [
      ...cours,
      { id: "dentiste", title: "Dentiste", kind: "fixed", start: at(today, "07:00"), end: at(today, "08:00") },
      { id: "autre", title: "Autre", kind: "flexible", start: at(today, "08:15"), end: at(today, "09:00") },
    ];
    const slot = findSlot(vocab, busy, small, now, today)!;
    // 8 h 15 de marge après le dentiste, puis la tâche « autre » jusqu'à 9 h.
    expect(local(slot.start)).toBe("2026-12-28 09:00");
  });
});

describe("fenêtre de recherche (ELIO-38)", () => {
  const today = "2026-12-26";
  const now = at(today, "08:00");

  it("« pas avant dans 3 semaines » sans date limite : cherche à partir de cette date (avant : aucun créneau)", () => {
    const slot = findSlot({ ...german, earliest: "2027-01-16" }, [], DEFAULT_SETTINGS, now, today)!;
    expect(local(slot.start)).toBe("2027-01-16 07:00");
    expect(searchWindow({ ...german, earliest: "2027-01-16" }, DEFAULT_SETTINGS, today)).toEqual({ from: "2027-01-16", lastDay: "2027-01-29" });
  });

  it("échéance lointaine : la fenêtre va jusqu'à la date limite, bornée à 90 jours", () => {
    expect(searchWindow({ ...german, deadline: "2027-02-06" }, DEFAULT_SETTINGS, today)).toEqual({ from: today, lastDay: "2027-02-06" });
    expect(searchWindow({ ...german, deadline: "2027-12-31" }, DEFAULT_SETTINGS, today)!.lastDay).toBe(addDays(today, MAX_HORIZON_DAYS - 1));
    expect(searchWindow({ ...german, earliest: "2027-06-01" }, DEFAULT_SETTINGS, today)).toBeNull();
  });

  it("planningLastDay : le jour le plus lointain des tâches, null sans tâche", () => {
    const tasks = [{ ...german, deadline: "2027-01-10" }, { ...german, earliest: "2027-01-20" }];
    expect(planningLastDay(tasks, DEFAULT_SETTINGS, today)).toBe("2027-02-02");
    expect(planningLastDay([], DEFAULT_SETTINGS, today)).toBeNull();
  });
});
