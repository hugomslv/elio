import { describe, expect, it } from "vitest";
import { originOnRollover, taskMarks } from "@/lib/taskOrigin";
import { localToMs } from "@/lib/time";

const TZ = "Europe/Zurich";
const start = (date: string, time: string) => new Date(localToMs(date, time, TZ)).toISOString();

describe("originOnRollover", () => {
  it("retient le jour local où la tâche était prévue, au premier report", () => {
    expect(originOnRollover({ postpone_count: 0, scheduled_start: start("2027-01-20", "20:30"), earliest: null }, TZ)).toBe("2027-01-20");
    // 23 h 30 à Zurich est déjà le lendemain en UTC : c'est le jour local qui compte.
    expect(originOnRollover({ postpone_count: 0, scheduled_start: start("2027-01-20", "23:30"), earliest: null }, TZ)).toBe("2027-01-20");
  });

  it("ne touche à rien aux reports suivants ni sans créneau", () => {
    expect(originOnRollover({ postpone_count: 1, scheduled_start: start("2027-01-21", "18:00"), earliest: "2027-01-20" }, TZ)).toBeNull();
    expect(originOnRollover({ postpone_count: 0, scheduled_start: null, earliest: null }, TZ)).toBeNull();
  });
});

describe("taskMarks", () => {
  it("une tâche jamais reportée n'a pas de marque", () => {
    expect(taskMarks({ postpone_count: 0, scheduled_start: start("2027-01-22", "10:00"), earliest: "2027-01-20" }, TZ)).toEqual({
      movedByElio: false,
      from: null,
    });
  });

  it("une tâche reportée donne son jour d'origine", () => {
    expect(taskMarks({ postpone_count: 2, scheduled_start: start("2027-01-22", "10:00"), earliest: "2027-01-20" }, TZ)).toEqual({
      movedByElio: true,
      from: "2027-01-20",
    });
  });

  it("reportée avant qu'on retienne l'origine : marquée, sans jour", () => {
    expect(taskMarks({ postpone_count: 1, scheduled_start: start("2027-01-22", "10:00"), earliest: null }, TZ)).toEqual({ movedByElio: true, from: null });
    // Un « pas avant » qui n'est pas antérieur au créneau ne dit rien de l'origine.
    expect(taskMarks({ postpone_count: 1, scheduled_start: start("2027-01-22", "10:00"), earliest: "2027-01-22" }, TZ).from).toBeNull();
  });
});
