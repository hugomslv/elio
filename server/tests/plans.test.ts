import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type FakeDb } from "./helpers/fakeDb";
import type { CalendarBusy, CalendarProvider } from "@/lib/calendars/types";
import type { Action } from "@/lib/interpret";

// ELIO-58 : un projet pas encore sûr bloque ses jours, prévient en cas de conflit et tient sa note à jour. Claude est simulé.
const state = vi.hoisted(() => ({ db: null as unknown as FakeDb, google: null as unknown as CalendarProvider, busy: [] as CalendarBusy[] }));
vi.mock("@/lib/db", async (orig) => ({ ...(await orig<object>()), db: () => state.db.client, getProfile: vi.fn() }));
vi.mock("@/lib/calendars/google", () => ({ googleProvider: () => state.google }));
vi.mock("@/lib/hyperplanning", () => ({ listSchool: async () => [] }));
const ai = vi.hoisted(() => ({ interpret: vi.fn() }));
vi.mock("@/lib/interpret", async (orig) => ({ ...(await orig<object>()), interpret: ai.interpret }));

const { handleMessage, loadBusy, loadCtx, NO_CHANGES, runActions } = await import("@/lib/orchestrator");
const { agenda } = await import("@/lib/agenda");
const { todayPlan } = await import("@/lib/routines");
const { budgetTotal, cleanBudget, mergeNote, planDates, planNoteBlock, savingAdvice } = await import("@/lib/plans-core");
const { localToMs } = await import("@/lib/time");

const U = "u1";
const NOW = Date.parse("2026-12-23T13:00:00Z");
const at = (date: string, time: string) => localToMs(date, time);
type Plan = Extract<Action, { type: "plan" }>;

const plan = (over: Partial<Plan> = {}): Plan => ({
  type: "plan", ref: "", title: "", start: "", end: "", place: "", people: [], removePeople: [], status: "unchanged", budget: [], duringPlan: false, ...over,
});
const holidays = (over: Partial<Plan> = {}) =>
  plan({ title: "Vacances de mars", start: "2027-03-01", end: "2027-03-05", people: ["Lilou", "Lucie", "Angela", "Valentin", "Juan"], status: "maybe", ...over });
const event = (over: Partial<Extract<Action, { type: "add_event" }>> = {}): Action => ({
  type: "add_event", title: "Repas", date: "2027-03-03", start: "12:00", end: null, durationMin: 90, people: [], ...over,
});

const ctx = () =>
  loadCtx(U, { user_id: U, timezone: "Europe/Zurich", first_name: "Joe", google_refresh_token: "rt", google_calendar_id: "primary", hyperplanning_url: null, settings: {} } as never);
async function send(text: string, ...actions: Action[]) {
  ai.interpret.mockResolvedValueOnce({ actions, reply: "Ok !" });
  return handleMessage(await ctx(), text, NOW);
}
const saved = () => state.db.tables.plans[0];
const note = () => state.db.tables.notes[0] as { id: string; title: string; text: string };

beforeEach(() => {
  ai.interpret.mockReset();
  state.busy = [];
  state.google = {
    id: "google",
    listBusy: vi.fn(async (from: number, to: number) => state.busy.filter((b) => b.start < to && b.end > from).map((b) => ({ ...b }))),
    createEvent: vi.fn(async () => "g-new"),
    updateEvent: vi.fn(async () => undefined),
    deleteEvent: vi.fn(async () => undefined),
  };
  state.db = fakeDb({ calendar_accounts: [], people: [], messages: [], tasks: [], notes: [], links: [], plans: [] });
});

describe("créer un projet", () => {
  it("bloque les dates, crée les fiches et une note reliée à chacun", async () => {
    const reply = await send("vacances en mars", holidays());
    expect(reply).toContain("« Vacances de mars » du 1er au 5 mars 2027 avec Lilou, Lucie, Angela, Valentin, Juan : pas encore sûr, je garde ces dates.");
    expect(saved()).toMatchObject({ owner: U, status: "maybe", starts_on: "2027-03-01", ends_on: "2027-03-05", note_id: note().id });
    expect(state.db.tables.people.map((p) => p.name)).toEqual(["Lilou", "Lucie", "Angela", "Valentin", "Juan"]);
    expect(state.db.tables.links.filter((l) => l.to_type === "person")).toHaveLength(5);
    expect(state.db.tables.notes).toHaveLength(1);
    expect(note().title).toBe("Vacances de mars");
  });

  it("sans dates connues : enregistre, ne bloque rien et les demande", async () => {
    const reply = await send("vacances en mars", holidays({ start: "", end: "" }));
    expect(reply).toContain("du combien au combien ?");
    expect(saved()).toMatchObject({ starts_on: null, ends_on: null });
    expect((await loadBusy(await ctx(), NOW)).filter((b) => b.kind === "plan")).toEqual([]);
  });

  it("signale ce qui est déjà dans l'agenda, même loin", async () => {
    state.busy = [{ id: "g1", title: "Dentiste", kind: "fixed", start: at("2027-03-02", "10:00"), end: at("2027-03-02", "11:00") }];
    expect(await send("vacances", holidays())).toContain("tu as déjà à ces dates : Dentiste.");
  });

  it("refuse des dates impossibles, passées ou à l'envers", async () => {
    for (const bad of [{ start: "2027-02-30" }, { start: "2026-03-01", end: "2026-03-05" }, { end: "2027-02-01" }, { end: "2027-12-01" }]) await send("vacances", holidays(bad));
    expect(state.db.tables.plans).toEqual([]);
  });
});

describe("conflits", () => {
  beforeEach(() => send("vacances", holidays()));

  it("ne range pas un rendez-vous pendant le projet : Elio dit ce qui est prévu et demande", async () => {
    const reply = await send("repas le 3 mars", event());
    expect(reply).toBe("Tu as déjà prévu « Vacances de mars » du 1er au 5 mars 2027 (pas encore sûr). Je n'ai pas noté « Repas » : je l'ajoute quand même ?");
    expect(state.google.createEvent).not.toHaveBeenCalled();
    expect(ai.interpret.mock.calls.at(-1)![2]).toContain("[P1] Vacances de mars (du 1er au 5 mars 2027, 2027-03-01 à 2027-03-05 ; pas encore sûr");
  });

  it("le range après confirmation, et sans rien dire la veille et le lendemain du séjour", async () => {
    expect(await send("oui", event({ duringPlan: true }))).toBe("Ok !");
    await send("la veille", event({ date: "2027-02-28" }), event({ date: "2027-03-06", title: "Brunch" }));
    expect(state.google.createEvent).toHaveBeenCalledTimes(3);
  });

  it("demande aussi pour un deuxième projet aux mêmes dates", async () => {
    expect(await send("ski", plan({ title: "Ski", start: "2027-03-05", end: "2027-03-07", status: "maybe" }))).toContain("Tu as déjà prévu « Vacances de mars »");
    expect(state.db.tables.plans).toHaveLength(1);
  });

  it("un mail est rangé avec un avertissement, et ne peut pas créer de projet", async () => {
    const c = await ctx();
    const st = { busy: await loadBusy(c, NOW), tasks: [] };
    const lines = await runActions(c, [event(), holidays({ title: "Arnaque" })], st, NOW);
    expect(lines).toEqual(["Attention, ça tombe en même temps que : Vacances de mars (pas encore sûr).", NO_CHANGES]);
    expect(state.db.tables.plans).toHaveLength(1);
  });

  it("le planificateur ne met aucune tâche pendant le séjour", async () => {
    const reply = await send("tâche", { type: "add_task", title: "Réviser", durationMin: 60, deadline: "2027-03-10", earliest: "2027-03-02", priority: 1, schoolOk: false });
    expect(reply).toContain("samedi 6 mars");
  });
});

describe("modifier un projet", () => {
  beforeEach(() => send("vacances", holidays()));

  it("ajoute le budget à la note, calcule l'épargne, et garde ce que joe a écrit", async () => {
    Object.assign(note(), { text: `${note().text}\n\nPrendre les skis` });
    const reply = await send("combien ?", plan({ ref: "P1", budget: [{ label: "Train", low: 80, high: 120 }, { label: "Logement", low: 200, high: 300 }] }));
    // 68 jours, 2 mois pleins : 420 / 2 = 210.
    expect(reply).toContain("Compte 280 à 420 CHF par personne, soit environ 210 CHF par mois d'ici au départ pour être large.");
    expect(note().text).toContain("- Train : 80 à 120 CHF");
    expect(note().text).toContain("Prendre les skis");
    expect(note().text.match(/Statut/g)).toHaveLength(1);
    expect(state.db.tables.notes).toHaveLength(1);
  });

  it("confirme, déplace en gardant la durée, retire quelqu'un", async () => {
    await send("c'est bon", plan({ ref: "P1", status: "confirmed", start: "2027-03-08", removePeople: ["lucie"] }));
    expect(saved()).toMatchObject({ status: "confirmed", starts_on: "2027-03-08", ends_on: "2027-03-12", people: ["Lilou", "Angela", "Valentin", "Juan"] });
    expect(note().text).toContain("Statut : confirmé");
  });

  it("annulé, il libère ses dates", async () => {
    expect(await send("on part plus", plan({ ref: "P1", status: "cancelled" }))).toContain("est annulé, ces dates sont de nouveau libres.");
    await send("repas le 3 mars", event());
    expect(state.google.createEvent).toHaveBeenCalledTimes(1);
  });

  it("une réf. inconnue ne change rien, et le projet d'un autre compte reste invisible", async () => {
    saved().owner = "u2";
    expect(await send("annule", plan({ ref: "P1", status: "cancelled" }))).toContain("Je ne retrouve pas de quel projet tu parles");
    expect(saved().status).toBe("maybe");
  });
});

describe("affichage", () => {
  it("l'agenda donne le projet jour par jour ; la to-do du jour ne le prend pas pour un rendez-vous", async () => {
    await send("vacances", holidays({ start: "2026-12-23", end: "2026-12-24" }));
    const c = await ctx();
    const days = (await agenda(c, "2026-12-22", 4)).days;
    expect(days.map((d) => d.plans?.length ?? 0)).toEqual([0, 1, 1, 0]);
    expect(days[1].plans![0]).toMatchObject({ title: "Vacances de mars", confirmed: false, noteId: note().id });
    expect((await todayPlan(c, NOW)).events).toEqual([]);
  });

  it("sans la table (migration pas encore passée), Elio continue de marcher", async () => {
    const real = state.db.client as { from: (t: string) => unknown };
    state.db.client = { ...real, from: (t: string) => { if (t === "plans") throw new Error("relation \"plans\" does not exist"); return real.from(t); } };
    await send("repas", event());
    expect(state.google.createEvent).toHaveBeenCalledTimes(1);
    expect(await send("vacances", holidays())).toContain("je n'arrive pas à lire tes projets");
  });
});

describe("calculs", () => {
  it("écrit les dates en clair", () => {
    expect(planDates("2027-03-06", "2027-03-06")).toBe("le 6 mars 2027");
    expect(planDates("2027-02-27", "2027-03-01")).toBe("du 27 février au 1er mars 2027");
    expect(planDates("2026-12-30", "2027-01-02")).toBe("du 30 décembre 2026 au 2 janvier 2027");
  });
  it("nettoie le budget de l'IA et calcule l'épargne", () => {
    const items = cleanBudget([{ label: "Repas", low: 200, high: 100.4 }, { label: " ", low: 1, high: 2 }, { label: "Vol", low: -5, high: 50 }]);
    expect(items).toEqual([{ label: "Repas", low: 100, high: 200 }]);
    expect(budgetTotal(items)).toEqual({ low: 100, high: 200 });
    expect(savingAdvice(items, "2027-02-01", "2027-03-01")).toBe("environ 50 CHF par semaine d'ici au départ");
    expect(savingAdvice(items, "2027-02-27", "2027-03-01")).toBeNull();
    expect(savingAdvice(items, "2027-02-01", null)).toBeNull();
  });
  it("ajoute le nouveau bloc à la suite si l'ancien a été réécrit", () => {
    const p = { id: "p", title: "V", status: "maybe" as const, starts_on: null, ends_on: null, place: null, people: [], budget: null, note_id: null };
    expect(mergeNote("Mon texte", p, { ...p, place: "Rome" })).toBe(`Mon texte\n\n${planNoteBlock({ ...p, place: "Rome" })}`);
  });
});
