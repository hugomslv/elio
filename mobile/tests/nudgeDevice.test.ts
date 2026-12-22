import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Nudge } from "../lib/nudgeLogic";

/** Faux centre de notifications : ce qui est en attente sur le téléphone. */
const pending = new Map<string, unknown>();

vi.mock("expo-notifications", () => ({
  SchedulableTriggerInputTypes: { DATE: "date" },
  setNotificationCategoryAsync: async () => undefined,
  scheduleNotificationAsync: async (n: { identifier: string }) => void pending.set(n.identifier, n),
  getAllScheduledNotificationsAsync: async () => [...pending.keys()].map((identifier) => ({ identifier })),
  cancelScheduledNotificationAsync: async (id: string) => void pending.delete(id),
  dismissNotificationAsync: async () => undefined,
}));
vi.mock("../lib/pushDevice", () => ({ canNotify: () => true, ensureChannel: async () => undefined, readPermission: async () => ({ granted: true }) }));

type Device = typeof import("../lib/nudgeDevice");
let device: Device;
const nudge = (id: string, taskId?: string, at = Date.now() + 60_000): Nudge => ({ id: `elio.nudge.${id}`, at, title: "Hey boss", body: "X", taskId });
const ids = () => [...pending.keys()].sort();

beforeEach(async () => {
  pending.clear();
  vi.resetModules();
  device = await import("../lib/nudgeDevice");
});

describe("applyNudges", () => {
  it("remplace nos notifs et ne touche pas aux autres", async () => {
    pending.set("autre", {});
    pending.set("elio.nudge.vieux", {});
    await device.applyNudges([nudge("a"), nudge("passee", undefined, Date.now() - 1)], device.nudgeGeneration());
    expect(ids()).toEqual(["autre", "elio.nudge.a"]);
  });

  it("une tâche cochée pendant la pose ne revient pas, et le reste est bien posé", async () => {
    const run = device.applyNudges([nudge("after.t", "t"), nudge("b"), nudge("c")], device.nudgeGeneration());
    await device.dropTaskNudges("t");
    await run;
    expect(ids()).toEqual(["elio.nudge.b", "elio.nudge.c"]);
  });

  it("« Plus tard » garde les autres notifs", async () => {
    await device.applyNudges([nudge("b")], device.nudgeGeneration());
    await device.scheduleNudge(nudge("after.t", "t"));
    expect(ids()).toEqual(["elio.nudge.after.t", "elio.nudge.b"]);
  });

  it("à la déconnexion tout part, même un calcul déjà lancé", async () => {
    const started = device.nudgeGeneration();
    await device.applyNudges([nudge("a")], started);
    await device.clearNudges();
    await device.applyNudges([nudge("b")], started);
    expect(ids()).toEqual([]);
  });

  it("un calcul périmé n'annule pas le nettoyage de la déconnexion en attente", async () => {
    const started = device.nudgeGeneration();
    const first = device.applyNudges([nudge("a"), nudge("b")], started);
    for (let i = 0; i < 10; i++) await Promise.resolve();
    const clear = device.clearNudges();
    const stale = device.applyNudges([nudge("c")], started);
    await Promise.all([first, clear, stale]);
    expect(ids()).toEqual([]);
  });

  it("coche une tâche avant tout calcul (app rouverte) : ses notifs posées hier partent", async () => {
    pending.set("elio.nudge.after.t", {});
    await device.dropTaskNudges("t");
    expect(ids()).toEqual([]);
  });
});
