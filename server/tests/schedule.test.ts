import { describe, expect, it } from "vitest";
import { CATCH_UP_MIN, dueRoutines, routineTime, runKey, type ScheduleProfile } from "@/lib/schedule";
import { isValidTimeZone, localToMs, msToLocal, todayLocal, userTimeZone } from "@/lib/time";

const zurich: ScheduleProfile = { timezone: "Europe/Zurich", settings: { morningTime: "07:00", eveningTime: "21:00" } };
const newYork: ScheduleProfile = { timezone: "America/New_York", settings: { morningTime: "07:00", eveningTime: "21:00" } };
const utc = (iso: string) => Date.parse(iso);
const none = new Set<string>();

describe("dueRoutines", () => {
  it("lance la to-do à l'heure choisie dans le fuseau de l'utilisateur (Zurich, hiver = UTC+1)", () => {
    expect(dueRoutines(utc("2026-12-21T05:45:00Z"), zurich, none)).toEqual([]);
    expect(dueRoutines(utc("2026-12-21T06:00:00Z"), zurich, none)).toEqual([{ routine: "morning", localDate: "2026-12-21" }]);
    expect(dueRoutines(utc("2026-12-21T20:00:00Z"), zurich, none)).toEqual([{ routine: "evening", localDate: "2026-12-21" }]);
  });

  it("New York : 7 h locales = 12 h UTC en hiver", () => {
    expect(dueRoutines(utc("2026-12-21T06:00:00Z"), newYork, none)).toEqual([]);
    expect(dueRoutines(utc("2026-12-21T11:45:00Z"), newYork, none)).toEqual([]);
    expect(dueRoutines(utc("2026-12-21T12:00:00Z"), newYork, none)).toEqual([{ routine: "morning", localDate: "2026-12-21" }]);
  });

  it("le bilan de 21 h à New York tombe le lendemain en UTC mais garde la date locale", () => {
    expect(dueRoutines(utc("2026-12-22T02:15:00Z"), newYork, none)).toEqual([{ routine: "evening", localDate: "2026-12-21" }]);
  });

  it("suit l'heure d'été : 7 h à Zurich = 5 h UTC en juillet", () => {
    expect(dueRoutines(utc("2027-07-01T04:45:00Z"), zurich, none)).toEqual([]);
    expect(dueRoutines(utc("2027-07-01T05:00:00Z"), zurich, none)).toEqual([{ routine: "morning", localDate: "2027-07-01" }]);
  });

  it("le jour du passage à l'heure d'été (28 mars 2027), 7 h reste 7 h locales", () => {
    expect(dueRoutines(utc("2027-03-28T05:00:00Z"), zurich, none)).toEqual([{ routine: "morning", localDate: "2027-03-28" }]);
    expect(dueRoutines(utc("2027-03-28T04:59:00Z"), zurich, none)).toEqual([]);
  });

  it("New York passe à l'heure d'été deux semaines avant Zurich (14 mars 2027)", () => {
    expect(dueRoutines(utc("2027-03-15T11:00:00Z"), newYork, none)).toEqual([{ routine: "morning", localDate: "2027-03-15" }]);
    expect(dueRoutines(utc("2027-03-15T06:00:00Z"), zurich, none)).toEqual([{ routine: "morning", localDate: "2027-03-15" }]);
  });

  it("rattrape un tick manqué pendant 3 heures, jamais après", () => {
    const at = localToMs("2026-12-21", "07:00", "Europe/Zurich");
    expect(dueRoutines(at + 50 * 60_000, zurich, none)).toEqual([{ routine: "morning", localDate: "2026-12-21" }]);
    expect(dueRoutines(at + (CATCH_UP_MIN - 1) * 60_000, zurich, none)).toHaveLength(1);
    expect(dueRoutines(at + CATCH_UP_MIN * 60_000, zurich, none)).toEqual([]);
    expect(dueRoutines(at + 6 * 3_600_000, zurich, none)).toEqual([]);
  });

  it("rattrape après minuit un bilan prévu tard le soir, avec la date de la veille", () => {
    const late = { timezone: "Europe/Zurich", settings: { eveningTime: "23:30" } };
    expect(dueRoutines(utc("2026-12-21T23:15:00Z"), late, none)).toEqual([{ routine: "evening", localDate: "2026-12-21" }]);
  });

  it("ne relance pas une routine déjà lancée ce jour-là", () => {
    const now = utc("2026-12-21T06:15:00Z");
    expect(dueRoutines(now, zurich, new Set([runKey("morning", "2026-12-21")]))).toEqual([]);
    // Celle de la veille ne compte pas pour aujourd'hui.
    expect(dueRoutines(now, zurich, new Set([runKey("morning", "2026-12-20")]))).toHaveLength(1);
  });

  it("une suite de ticks toutes les 15 min ne lance chaque routine qu'une fois par jour", () => {
    const ran = new Set<string>();
    const launched: string[] = [];
    const start = utc("2026-12-21T00:00:00Z");
    for (let t = start; t < start + 2 * 86_400_000; t += 15 * 60_000) {
      for (const d of dueRoutines(t, zurich, ran)) {
        ran.add(runKey(d.routine, d.localDate));
        launched.push(`${runKey(d.routine, d.localDate)}@${msToLocal(t, "Europe/Zurich").time}`);
      }
    }
    expect(launched).toEqual([
      "morning:2026-12-21@07:00",
      "evening:2026-12-21@21:00",
      "morning:2026-12-22@07:00",
      "evening:2026-12-22@21:00",
    ]);
  });

  it("utilise les heures choisies, ou les heures par défaut si le réglage manque ou est invalide", () => {
    const custom = { timezone: "Europe/Zurich", settings: { morningTime: "06:15", eveningTime: "19:45" } };
    expect(dueRoutines(utc("2026-12-21T05:15:00Z"), custom, none)).toEqual([{ routine: "morning", localDate: "2026-12-21" }]);
    expect(routineTime({}, "morning")).toBe("07:00");
    expect(routineTime({ eveningTime: "25:00" }, "evening")).toBe("21:00");
    expect(routineTime({ eveningTime: 21 }, "evening")).toBe("21:00");
  });

  it("retombe sur le fuseau par défaut si celui du profil est inconnu", () => {
    const broken = { timezone: "Mars/Olympus", settings: {} };
    expect(dueRoutines(utc("2026-12-21T06:00:00Z"), broken, none)).toEqual([{ routine: "morning", localDate: "2026-12-21" }]);
  });
});

describe("time : fuseau en paramètre", () => {
  it("valide les fuseaux IANA", () => {
    expect(isValidTimeZone("America/New_York")).toBe(true);
    expect(isValidTimeZone("Pas/Un_Fuseau")).toBe(false);
    expect(userTimeZone(null)).toBe("Europe/Zurich");
    expect(userTimeZone("Asia/Tokyo")).toBe("Asia/Tokyo");
  });

  it("donne la date locale de chaque fuseau", () => {
    const now = utc("2026-12-22T03:00:00Z");
    expect(todayLocal(now)).toBe("2026-12-22");
    expect(todayLocal(now, "America/New_York")).toBe("2026-12-21");
  });
});
