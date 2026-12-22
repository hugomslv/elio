import { describe, expect, it } from "vitest";
import type { AgendaDay } from "../lib/agenda";
import {
  afterId,
  DEFAULT_NUDGES,
  isQuiet,
  listTitles,
  MAX_NUDGES,
  parseNudgePrefs,
  parseSnoozes,
  planNudges,
  zonedMs,
  type NudgeInput,
} from "../lib/nudgeLogic";

const tz = "Europe/Zurich";
const D = "2026-12-22";
const at = (time: string, date = D) => zonedMs(date, time, tz);
const task = (id: string, time: string, durationMin = 60, done = false) => ({ id, title: `Tâche ${id}`, time, durationMin, done });
const event = (title: string, time: string, end: string) => ({ title, time, end, kind: "fixed" as const });
const day = (date: string, events: AgendaDay["events"], tasks: AgendaDay["tasks"]): AgendaDay => ({ date, events, tasks });

const only = (kind: "before" | "after" | "day") => ({ ...DEFAULT_NUDGES, before: false, after: false, day: false, [kind]: true });
const run = (days: AgendaDay[], over: Partial<NudgeInput> = {}) =>
  planNudges({ days, now: at("06:00"), tz, prefs: DEFAULT_NUDGES, snoozes: {}, morningTime: "07:00", eveningTime: "21:00", serverPush: false, ...over });

describe("zonedMs", () => {
  it("suit le fuseau du profil, été comme hiver", () => {
    expect(new Date(at("08:00")).toISOString()).toBe("2026-12-22T07:00:00.000Z");
    expect(new Date(zonedMs("2026-07-01", "08:00", tz)).toISOString()).toBe("2026-07-01T06:00:00.000Z");
    expect(new Date(zonedMs("2026-03-29", "08:00", tz)).toISOString()).toBe("2026-03-29T06:00:00.000Z");
  });
});

describe("planNudges : avant", () => {
  const days = [day(D, [event("Dentiste", "14:00", "14:30"), event("Vacances", "00:00", "24:00")], [task("a", "10:00"), task("b", "11:00", 30, true)])];

  it("prévient 10 min avant, sauf ce qui est coché ou dure toute la journée", () => {
    const out = run(days, { prefs: only("before") });
    expect(out.map((n) => [n.at, n.body])).toEqual([
      [at("09:50"), "Tâche a (1 h)"],
      [at("13:50"), "Dentiste, à 14:00"],
    ]);
    expect(out.every((n) => n.title.includes("10 min"))).toBe(true);
  });

  it("ne pose rien dans le passé", () => {
    expect(run(days, { prefs: only("before"), now: at("09:50") }).map((n) => n.at)).toEqual([at("13:50")]);
  });

  it("garde les mêmes textes et identifiants d'un calcul à l'autre, tous uniques", () => {
    const twice = [day(D, [event("Maths", "14:00", "15:00"), event("Maths", "14:00", "15:00")], [task("a", "10:00")])];
    const out = run(twice);
    expect(run(twice)).toEqual(out);
    expect(new Set(out.map((n) => n.id)).size).toBe(out.length);
  });

  it("au-delà de demain, seulement les rendez-vous", () => {
    const out = run([day("2026-12-23", [], [task("a", "10:00")]), day("2026-12-24", [event("Dentiste", "14:00", "14:30")], [task("c", "10:00")])], { prefs: only("before") });
    expect(out.map((n) => n.at)).toEqual([at("09:50", "2026-12-23"), at("13:50", "2026-12-24")]);
  });
});

describe("planNudges : après", () => {
  it("demande 5 min après la fin, seulement pour les tâches", () => {
    const out = run([day(D, [event("Dentiste", "14:00", "14:30")], [task("a", "10:00", 45)])], { prefs: only("after") });
    expect(out).toMatchObject([{ id: afterId("a"), at: at("10:50"), body: "Tâche a", taskId: "a" }]);
  });

  it("laisse le bilan du soir parler des tâches du soir, s'il y en a un", () => {
    const days = [day(D, [], [task("a", "20:00")])];
    expect(run(days, { prefs: only("after"), serverPush: true })).toEqual([]);
    expect(run(days, { prefs: only("after") }).map((n) => n.at)).toEqual([at("21:05")]);
    const both = run(days, { prefs: { ...only("after"), day: true } });
    expect(both.filter((n) => n.at >= at("21:00")).map((n) => n.id)).toEqual([`elio.nudge.day.${D}.evening`]);
  });

  it("« Plus tard » remplace la question, même si la tâche a glissé à demain, et s'arrête une fois cochée", () => {
    const later = at("12:00");
    const args = { prefs: only("after"), snoozes: { a: later } };
    expect(run([day(D, [], [task("a", "10:00")])], args).map((n) => n.at)).toEqual([later]);
    expect(run([day("2026-12-23", [], [task("a", "10:00")])], args).map((n) => n.at)).toEqual([later]);
    expect(run([day(D, [], [task("a", "10:00", 60, true)])], args)).toEqual([]);
  });
});

describe("planNudges : points de la journée", () => {
  const days = [day(D, [event("Maths", "08:00", "09:00"), event("Gym", "18:30", "20:00")], [task("a", "10:00"), task("b", "15:00")])];

  it("matin, midi, fin d'après-midi et soir quand le serveur n'envoie rien", () => {
    const out = run(days, { prefs: only("day") });
    expect(out.map((n) => [n.at, n.body])).toEqual([
      [at("07:00"), "08:00 Maths, 10:00 Tâche a, 15:00 Tâche b et 1 autre"],
      [at("12:30"), "Tâche b et Gym"],
      [at("17:30"), "Tâche a, Tâche b et Gym"],
      [at("21:00"), "Tu as fait ça ? Tâche a et Tâche b. Coche ce qui est fait."],
    ]);
  });

  it("pas de doublon avec le brief et le bilan du serveur", () => {
    expect(run(days, { prefs: only("day"), serverPush: true }).map((n) => n.at)).toEqual([at("12:30"), at("17:30")]);
  });

  it("se tait s'il tombe juste à côté d'une autre notif", () => {
    const near = [day(D, [event("Dentiste", "12:45", "13:15")], [])];
    expect(run(near, { serverPush: true }).map((n) => n.at)).toEqual([at("12:35")]);
  });

  it("une journée vide n'a que le mot du matin", () => {
    expect(run([day(D, [], [])]).map((n) => n.at)).toEqual([at("07:00")]);
  });
});

describe("réglages", () => {
  const days = [day(D, [event("Train", "06:30", "07:00"), event("Concert", "23:00", "23:30")], [task("a", "10:00")])];

  it("l'interrupteur général coupe tout, « Plus tard » compris", () => {
    expect(run(days, { prefs: { ...DEFAULT_NUDGES, on: false }, snoozes: { a: at("12:00") } })).toEqual([]);
  });

  it("respecte les heures calmes, même à cheval sur minuit", () => {
    expect(run(days, { prefs: only("before") }).map((n) => n.at)).toEqual([at("09:50")]);
    expect(run(days, { prefs: { ...only("before"), quietTo: "22:00" } })).toHaveLength(3);
    expect(isQuiet("23:00", "22:00", "07:00")).toBe(true);
    expect(isQuiet("07:00", "22:00", "07:00")).toBe(false);
    expect(isQuiet("13:00", "12:00", "14:00")).toBe(true);
  });

  it("reste sous la limite d'iOS en gardant les plus proches", () => {
    const busy = Array.from({ length: 7 }, (_, i) =>
      day(`2026-12-${22 + i}`, Array.from({ length: 14 }, (_, h) => event(`E${h}`, `${String(8 + h).padStart(2, "0")}:00`, `${String(8 + h).padStart(2, "0")}:50`)), []),
    );
    const out = run(busy);
    expect(out).toHaveLength(MAX_NUDGES);
    expect(out[MAX_NUDGES - 1].at).toBeLessThan(at("00:00", "2026-12-27"));
  });

  it("relit des réglages abîmés sans planter", () => {
    expect(parseNudgePrefs(null)).toEqual(DEFAULT_NUDGES);
    expect(parseNudgePrefs("{oups")).toEqual(DEFAULT_NUDGES);
    expect(parseNudgePrefs('{"on":false,"quietFrom":"99:00","quietTo":"08:30","day":"non"}')).toEqual({ ...DEFAULT_NUDGES, on: false, quietTo: "08:30" });
    expect(parseSnoozes('{"a":10,"b":30,"c":"x"}', 20)).toEqual({ b: 30 });
    expect(parseSnoozes("null", 20)).toEqual({});
  });
});

it("listTitles", () => {
  expect(listTitles(["A"])).toBe("A");
  expect(listTitles(["A", "B", "C"])).toBe("A, B et C");
  expect(listTitles(["A", "B", "C", "D", "E"])).toBe("A, B, C et 2 autres");
});
