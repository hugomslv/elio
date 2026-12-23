import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type FakeDb } from "./helpers/fakeDb";
import type { Interpretation } from "@/lib/interpret";
import { cleanPlan, upcoming, whenLabel } from "@/lib/plannedMessages-core";

// ELIO-62 : messages WhatsApp à envoyer. Claude est simulé.
const state = vi.hoisted(() => ({ db: null as unknown as FakeDb }));
vi.mock("@/lib/db", () => ({
  db: () => state.db.client,
  getProfile: async (user_id: string) => ({ user_id, timezone: "Europe/Zurich", google_refresh_token: null, settings: {} }),
  unwrap: <T,>(res: { data: T; error: { message: string } | null }) => {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  },
}));
vi.mock("@/lib/hyperplanning", () => ({ listSchool: async () => [] }));
vi.mock("@/lib/session", () => ({ requireUser: async () => "u1", Unauthorized: class extends Error {} }));
const ai = vi.hoisted(() => ({ interpret: vi.fn() }));
vi.mock("@/lib/interpret", async (orig) => ({ ...(await orig<object>()), interpret: ai.interpret }));

const { handleMessageDetailed, loadCtx } = await import("@/lib/orchestrator");
const { NO_PLANNING } = await import("@/lib/plannedMessages");
const listRoute = await import("@/app/api/planned-messages/route");
const itemRoute = await import("@/app/api/planned-messages/[id]/route");

const NOW = Date.parse("2026-12-23T13:00:00Z"); // mercredi 23 décembre, 14 h à Zurich
const at = { date: "2026-12-23", time: "14:00" };
const ID = "2b9d6a4e-3f7a-4c1e-9a52-2d6f0e8b7c13";
const wednesday = (over = {}) => ({ id: ID, owner: "u1", to_name: "Mathias", weekdays: [3], on_date: null, at_time: "18:00", texts: ["A", "B", "C"], created_at: "2026-12-01", ...over });
const plan = (over = {}) => ({ type: "plan_message" as const, name: "Mathias", weekdays: [3], date: "", time: "18:00", texts: ["Tu viens vendredi ?", "Alors, vendredi ?"], replaces: "", ...over });

async function say(actions: Interpretation["actions"], allowChanges = true) {
  ai.interpret.mockResolvedValueOnce({ actions, reply: "Ok !" });
  return handleMessageDetailed(await loadCtx("u1"), "message", NOW, "message", allowChanges);
}
const rows = () => state.db.tables.planned_messages;

beforeEach(() => {
  ai.interpret.mockReset();
  state.db = fakeDb({ planned_messages: [], tasks: [], people: [], messages: [], calendar_accounts: [], elio_events: [] });
});

describe("dates et versions", () => {
  it("chaque mercredi, une autre version que la semaine d'avant, sans répétition avant la fin de la liste", () => {
    const next = upcoming(wednesday(), at);
    expect(next.map((u) => u.date)).toEqual(["2026-12-23", "2026-12-30", "2027-01-06", "2027-01-13", "2027-01-20"]);
    expect(new Set(next.slice(0, 3).map((u) => u.text)).size).toBe(3);
    // Demandé un autre jour, le même mercredi garde le même texte.
    expect(upcoming(wednesday(), { date: "2026-12-29", time: "08:00" })[0]).toEqual(next[1]);
  });

  it("plusieurs jours par semaine : la version change aussi d'un jour à l'autre, y compris d'une semaine à la suivante", () => {
    const texts = upcoming(wednesday({ weekdays: [1, 4, 7] }), at).map((u) => u.text);
    texts.slice(1).forEach((t, i) => expect(t).not.toBe(texts[i]));
  });

  it("l'heure du jour passée : on commence la semaine suivante", () => {
    expect(upcoming(wednesday(), { date: "2026-12-23", time: "18:00" })[0].date).toBe("2026-12-30");
  });

  it("libellés", () => {
    expect(whenLabel(wednesday())).toBe("tous les mercredis à 18 h");
    expect(whenLabel(wednesday({ weekdays: [1, 3, 5], at_time: "09:30" }))).toBe("tous les lundis, mercredis et vendredis à 9 h 30");
    expect(whenLabel(wednesday({ weekdays: [], on_date: "2026-12-24" }))).toBe("le 24.12 à 18 h");
  });

  it("nettoie ce que Claude renvoie, et demande ce qui manque", () => {
    const ok = (d: string | null) => d || null;
    expect(cleanPlan(plan({ weekdays: [3, 3, 9], date: "2026-12-25", time: "25:00", texts: [" A ", "A", ""] }), at, ok)).toEqual({
      to_name: "Mathias", weekdays: [3], on_date: null, at_time: "18:00", texts: ["A"],
    });
    expect(cleanPlan(plan({ weekdays: [] }), at, ok)).toEqual({ error: "Quel jour veux-tu écrire à Mathias ?" });
    expect(cleanPlan(plan({ weekdays: [], date: "2026-12-22" }), at, ok)).toEqual({ error: "Le 22.12 à 18 h, c'est déjà passé : redis-moi quand écrire à Mathias." });
  });
});

describe("dire à Elio", () => {
  it("prévoit le message et dit clairement que c'est à l'utilisateur d'appuyer sur Envoyer", async () => {
    const { reply } = await say([plan()]);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatchObject({ owner: "u1", to_name: "Mathias", weekdays: [3], on_date: null, at_time: "18:00" });
    expect(reply).toContain("message à Mathias, tous les mercredis à 18 h");
    expect(reply).toContain("tu appuies sur Envoyer");
  });

  it("montre les messages prévus à Claude, les change et les arrête par leur réf.", async () => {
    state.db.tables.planned_messages = [wednesday()];
    await say([plan({ time: "12:00", weekdays: [4], replaces: "M1" })]);
    expect(ai.interpret.mock.calls[0][2]).toContain("- [M1] à Mathias, tous les mercredis à 18 h : « A »");
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatchObject({ id: ID, weekdays: [4], at_time: "12:00" });

    const { reply } = await say([{ type: "cancel", targets: ["M1"] }]);
    expect(reply).toContain("C'est arrêté : le message à Mathias (tous les jeudis à 12 h).");
    expect(rows()).toEqual([]);
  });

  it("déplacer un message comme un rendez-vous : Elio demande de le redire, rien ne change", async () => {
    state.db.tables.planned_messages = [wednesday()];
    const { reply } = await say([{ type: "move", targets: ["M1"], date: "2026-12-24", start: null }]);
    expect(reply).toContain("Pour changer le message à Mathias");
    expect(rows()[0]).toMatchObject({ weekdays: [3] });
  });

  it("un contenu partagé (écrit par d'autres) ne prévoit jamais de message", async () => {
    const { reply, done } = await say([plan()], false);
    expect(reply).toBe(NO_PLANNING);
    expect(done).toEqual([]);
    expect(rows()).toEqual([]);
  });

  it("migration 023 absente : le reste du message passe quand même", async () => {
    const client = state.db.client as { from: (t: string) => unknown };
    const from = client.from;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    client.from = (t) => {
      if (t === "planned_messages") throw new Error("table absente");
      return from(t);
    };
    expect((await say([])).reply).toBe("Ok !");
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

describe("API", () => {
  const del = (id: string) => itemRoute.DELETE(new Request(`http://localhost/api/planned-messages/${id}`, { method: "DELETE" }));

  it("liste les siens seulement, avec les prochains envois, et n'efface que les siens", async () => {
    const other = "3b9d6a4e-3f7a-4c1e-9a52-2d6f0e8b7c14";
    state.db.tables.planned_messages = [wednesday(), wednesday({ id: other, owner: "u2" }), wednesday({ id: "x", weekdays: [], on_date: "2020-01-01" })];
    const body = await (await listRoute.GET(new Request("http://localhost/api/planned-messages"))).json();
    expect(body).toHaveLength(1);
    expect(body[0]).toMatchObject({ id: ID, to: "Mathias", when: "tous les mercredis à 18 h", time: "18:00" });
    expect(body[0].upcoming.length).toBeGreaterThanOrEqual(4);

    expect((await del(other)).status).toBe(404);
    expect((await del(ID)).status).toBe(200);
    expect(rows().map((r) => r.id)).toEqual([other, "x"]);
  });
});
