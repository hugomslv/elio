import { describe, expect, it } from "vitest";
import { deadlineOf, planReminders, type DeviceReminder } from "@/lib/reminders-core";
import type { ReminderState, TaskRow } from "@/lib/db";

const TODAY = "2026-12-22";
const rem = (over: Partial<DeviceReminder> = {}): DeviceReminder => ({ id: "r1", title: "Rendre le dossier", due: "2026-12-24", done: false, ...over });
const task = (state: ReminderState | null, over: Partial<TaskRow> = {}): TaskRow => ({
  id: "t1", title: "Rendre le dossier", duration_min: 30, deadline: "2026-12-24", earliest: null, priority: 1, status: "todo", school_ok: false,
  postpone_count: 0, scheduled_start: null, scheduled_end: null, gcal_event_id: null, reminder_id: "r1", reminder_state: state, ...over,
});
const seen = (over: Partial<ReminderState> = {}): ReminderState => ({ title: "Rendre le dossier", due: "2026-12-24", done: false, ...over });
const plan = (reminders: DeviceReminder[], tasks: TaskRow[], day: string | null = null) => planReminders(reminders, tasks, TODAY, () => day);

describe("rappels de l'iPhone", () => {
  it("copie les rappels ouverts, une seule fois, et ignore ceux déjà faits", () => {
    const p = plan([rem(), rem(), rem({ id: "r2", done: true })], []);
    expect(p.insert.map((r) => r.id)).toEqual(["r1"]);
    expect(plan([rem()], [task(seen())])).toEqual({ insert: [], update: [], push: [] });
  });

  it("coché dans Elio : à cocher sur le téléphone ; décoché : à décocher", () => {
    expect(plan([rem()], [task(seen(), { status: "done" })]).push).toEqual([{ id: "r1", done: true }]);
    expect(plan([rem({ done: true })], [task(seen({ done: true }))]).push).toEqual([{ id: "r1", done: false }]);
  });

  it("coché sur le téléphone : la tâche est faite, et une tâche déjà faite n'est pas touchée", () => {
    expect(plan([rem({ done: true })], [task(seen())]).update[0].patch).toEqual({ reminder_state: seen({ done: true }), status: "done" });
    expect(plan([rem({ done: true })], [task(seen(), { status: "done" })]).update[0].patch).toEqual({ reminder_state: seen({ done: true }) });
  });

  it("décoché sur le téléphone : la tâche redevient à faire", () => {
    const p = plan([rem()], [task(seen({ done: true }), { status: "done" })]);
    expect(p.update[0].patch.status).toBe("todo");
    expect(p.push).toEqual([]);
  });

  it("rappel qui se répète : la tâche faite reste, la prochaine fois est une nouvelle tâche", () => {
    const next = rem({ due: "2026-12-31" });
    const p = plan([next], [task(seen(), { status: "done" })]);
    expect(p.update[0].patch).toEqual({ reminder_id: null, reminder_state: null });
    expect(p.insert).toEqual([next]);
    expect(p.push).toEqual([]);
  });

  it("rappel qui se répète terminé sur le téléphone : fait aujourd'hui, la fois suivante est une nouvelle tâche", () => {
    const next = rem({ due: "2026-12-25", recurring: true });
    const p = plan([next], [task(seen(), { scheduled_start: "2026-12-24T18:00:00Z" })]);
    expect(p.update[0]).toMatchObject({ patch: { status: "done", reminder_id: null }, unschedule: false });
    expect(p.insert).toEqual([next]);
  });

  it("nouveau téléphone : le même rappel sous un autre identifiant garde sa tâche et son créneau", () => {
    const p = plan([rem({ id: "neuf" })], [task(seen(), { scheduled_start: "2026-12-23T10:00:00Z" })]);
    expect(p.insert).toEqual([]);
    expect(p.update).toMatchObject([{ patch: { reminder_id: "neuf" }, unschedule: false }]);
    expect(p.update[0].patch.status).toBeUndefined();
  });

  it("échéance avancée avant le créneau prévu : la tâche retourne à placer ; sinon elle garde son créneau", () => {
    const placed = task(seen(), { scheduled_start: "2026-12-23T10:00:00Z", gcal_event_id: "e1" });
    expect(plan([rem({ due: "2026-12-22" })], [placed], "2026-12-23").update[0]).toMatchObject({ patch: { deadline: "2026-12-22" }, unschedule: true });
    expect(plan([rem({ due: "2026-12-30" })], [placed], "2026-12-23").update[0]).toMatchObject({ patch: { deadline: "2026-12-30" }, unschedule: false });
  });

  it("titre changé : l'échéance choisie dans Elio est gardée", () => {
    const p = plan([rem({ title: "Rendre le dossier final" })], [task(seen(), { deadline: "2026-12-23" })]);
    expect(p.update[0].patch).toMatchObject({ title: "Rendre le dossier final", deadline: "2026-12-23" });
  });

  it("rappel disparu : la tâche à faire est abandonnée, la tâche faite reste ; il revient s'il réapparaît", () => {
    expect(plan([], [task(seen())]).update[0].patch).toEqual({ reminder_state: null, status: "dropped" });
    expect(plan([], [task(seen(), { status: "done" })]).update[0].patch).toEqual({ reminder_state: null });
    expect(plan([], [task(null, { status: "dropped" })]).update).toEqual([]);
    expect(plan([rem()], [task(null, { status: "dropped" })]).update[0].patch.status).toBe("todo");
  });

  it("tâche supprimée dans Elio : le rappel du téléphone reste et ne la ressuscite pas", () => {
    expect(plan([rem()], [task(seen(), { status: "dropped" })])).toEqual({ insert: [], update: [], push: [] });
  });

  it("une échéance passée ne bloque pas le planificateur", () => {
    expect(deadlineOf("2026-12-01", TODAY)).toBeNull();
    expect(deadlineOf(TODAY, TODAY)).toBe(TODAY);
  });
});
