import { describe, expect, it } from "vitest";
import { deadlineLabel, toPlaceMeta, visibleToPlace } from "../lib/toPlace";
import type { ToPlaceTask } from "../lib/types";

const today = "2026-12-22";
const task = (id: string, over: Partial<ToPlaceTask> = {}): ToPlaceTask => ({ id, title: id, durationMin: 60, deadline: null, ...over });

describe("À placer", () => {
  it("échéance lisible", () => {
    expect(deadlineLabel(null, today)).toBeNull();
    expect(deadlineLabel("2026-12-20", today)).toBe("échéance passée");
    expect(deadlineLabel("2026-12-22", today)).toBe("pour aujourd'hui");
    expect(deadlineLabel("2026-12-23", today)).toBe("pour demain");
    expect(deadlineLabel("2026-12-25", today)).toBe("pour le 25 décembre");
  });

  it("durée puis échéance", () => {
    expect(toPlaceMeta({ durationMin: 90, deadline: "2026-12-23" }, today)).toBe("1 h 30 · pour demain");
    expect(toPlaceMeta({ durationMin: 30, deadline: null }, today)).toBe("30 min");
  });

  it("retire les tâches cochées ou supprimées, et tolère un ancien serveur", () => {
    expect(visibleToPlace([task("a"), task("b")], new Set(["a"])).map((t) => t.id)).toEqual(["b"]);
    expect(visibleToPlace(undefined, new Set())).toEqual([]);
  });
});
