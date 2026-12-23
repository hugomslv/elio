import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Action } from "@/lib/interpret";

// ELIO-55 : « j'habite à Fribourg », « je prends le train de Fribourg à Lausanne » dans la conversation.
vi.mock("@/lib/db", () => ({ db: vi.fn(), getProfile: vi.fn(), unwrap: vi.fn() }));
const brief = vi.hoisted(() => ({ saveBrief: vi.fn() }));
vi.mock("@/lib/brief", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/brief")>()), ...brief }));

const { BriefRefusal } = await import("@/lib/brief");
const { HOME_DIRECT_ONLY, runActions } = await import("@/lib/orchestrator");
const ctx = { userId: "u1" } as Parameters<typeof runActions>[0];
const home = (homePlace: string | null, commuteFrom: string | null = null, commuteTo: string | null = null): Action => ({
  type: "home_info",
  homePlace,
  commuteFrom,
  commuteTo,
});
/** Un message écrit par l'utilisateur : `targets` est présent (vide ici). */
const direct = { busy: [], tasks: [], targets: new Map() };

beforeEach(() => {
  brief.saveBrief.mockReset().mockResolvedValue({});
});

describe("home_info", () => {
  it("enregistre seulement ce que le message dit", async () => {
    const done: Action[] = [];
    expect(await runActions(ctx, [home("Fribourg")], direct, Date.now(), done)).toEqual([]);
    expect(brief.saveBrief).toHaveBeenCalledWith(ctx, { homePlace: "Fribourg" });
    await runActions(ctx, [home(null, "Fribourg", "Lausanne")], direct);
    expect(brief.saveBrief).toHaveBeenLastCalledWith(ctx, { commuteFrom: "Fribourg", commuteTo: "Lausanne" });
    expect(done).toHaveLength(1);
  });

  it("ville inconnue : Elio le dit simplement", async () => {
    brief.saveBrief.mockRejectedValue(new BriefRefusal("Je ne trouve pas la ville « Xyzzy »."));
    expect(await runActions(ctx, [home("Xyzzy")], direct)).toEqual(["Je ne trouve pas la ville « Xyzzy »."]);
  });

  it("un mail ou un partage ne change jamais la ville", async () => {
    expect(await runActions(ctx, [home("Genève")], { busy: [], tasks: [] })).toEqual([HOME_DIRECT_ONLY]);
    expect(brief.saveBrief).not.toHaveBeenCalled();
  });
});
