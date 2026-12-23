import { describe, expect, it } from "vitest";
import {
  coalesce, contactsOf, importedLabel, keepReminder, localDay, markOf, newContacts, NO_PREFS, ownEvents, parsePrefs, photoOf, planWrites, suspectLoss, userChanges, type NativeEvent,
} from "../lib/iphoneLogic";

const USER = "aaaaaaaa-1111-4111-8111-111111111111";
const A = "0b0b0b0b-0000-4000-8000-000000000001";
const B = "0b0b0b0b-0000-4000-8000-000000000002";
const H = 3_600_000;
const W = { from: 0, to: 1000 * H };
const slot = (start: number, title = "Réviser") => ({ title, start: start * H, end: (start + 1) * H });
const native = (id: string, start: number, over: Partial<NativeEvent> = {}): NativeEvent => ({ id: `ek-${id.slice(-1)}`, url: markOf(id, USER), ...slot(start), ...over });

describe("événements d'Elio sur le téléphone", () => {
  it("reconnaît les siens, jamais ceux d'un autre compte ni ceux de l'utilisateur", () => {
    const other = native(B, 3, { url: markOf(B, "bbbbbbbb-1") });
    const perso = native(B, 1, { id: "perso", url: "https://example.com" });
    const events = [native(A, 5), other, perso];
    const mine = ownEvents(events, USER, W, {});
    expect([...mine.keys()]).toEqual([A]);
    expect(photoOf(events, mine, USER).map((e) => e.id)).toEqual(["perso"]);
  });

  it("une copie faite par l'utilisateur est à lui : l'original ne bouge pas", () => {
    const events = [native(A, 2, { id: "copie" }), native(A, 5)];
    const written = { [A]: { ...slot(5), native: "ek-1" } };
    const mine = ownEvents(events, USER, W, written);
    expect(mine.get(A)!.id).toBe("ek-1");
    expect(userChanges(mine, written, W)).toEqual({ edits: [], deleted: [] });
    expect(photoOf(events, mine, USER).map((e) => e.id)).toEqual(["copie"]);
  });

  it("une répétition ajoutée par l'utilisateur n'est jamais supprimée et reste occupée", () => {
    const weekly = [native(A, 5, { recurring: true }), native(A, 173, { recurring: true })];
    const written = { [A]: { ...slot(5), native: "ek-1" } };
    const mine = ownEvents(weekly, USER, W, written);
    expect(mine.get(A)!.start).toBe(5 * H);
    expect(photoOf(weekly, mine, USER)).toHaveLength(1);
    expect(planWrites([], mine).remove).toEqual([]);
    // La première fois est sortie de la fenêtre : la suite est à l'utilisateur.
    const later = { from: 100 * H, to: 1000 * H };
    expect(ownEvents(weekly, USER, later, written).size).toBe(0);
    expect(ownEvents(weekly, USER, later, {}).size).toBe(0);
  });

  it("tout a disparu d'un coup : on attend une heure avant d'y croire", () => {
    expect(suspectLoss(0, 2, null, 0)).toEqual({ hold: false, since: null });
    expect(suspectLoss(4, 3, null, 0)).toEqual({ hold: false, since: null });
    expect(suspectLoss(0, 3, null, 5)).toEqual({ hold: true, since: 5 });
    expect(suspectLoss(0, 3, 5, 5 + H)).toEqual({ hold: false, since: 5 });
  });

  it("rien n'a bougé : ni changement ni écriture (les secondes ne comptent pas)", () => {
    const own = new Map([[A, native(A, 5, { start: 5 * H + 20_000 })]]);
    expect(userChanges(own, { [A]: slot(5) }, W)).toEqual({ edits: [], deleted: [] });
    expect(planWrites([{ id: A, ...slot(5) }], own)).toEqual({ create: [], update: [], remove: [] });
  });

  it("déplacé ou supprimé par l'utilisateur dans Calendrier", () => {
    const own = new Map([[A, native(A, 8)]]);
    expect(userChanges(own, { [A]: slot(5), [B]: slot(6) }, W)).toEqual({ edits: [{ id: A, ...slot(8) }], deleted: [B] });
  });

  it("hors de la fenêtre lue, une absence n'est pas une suppression", () => {
    expect(userChanges(new Map(), { [A]: slot(5) }, { from: 10 * H, to: 20 * H }).deleted).toEqual([]);
  });

  it("un événement jamais écrit ici (téléphone neuf) est créé, pas signalé supprimé", () => {
    expect(userChanges(new Map(), {}, W)).toEqual({ edits: [], deleted: [] });
    expect(planWrites([{ id: A, ...slot(5) }], new Map()).create).toHaveLength(1);
  });

  it("déplacé ou annulé par Elio", () => {
    const own = new Map([[A, native(A, 5)], [B, native(B, 6)]]);
    const plan = planWrites([{ id: A, ...slot(9) }], own);
    expect(plan).toEqual({ create: [], update: [{ native: "ek-1", event: { id: A, ...slot(9) } }], remove: [{ id: B, native: "ek-2" }] });
  });
});

describe("rappels et anniversaires", () => {
  it("date locale d'un rappel", () => {
    expect(localDay(new Date(2026, 11, 24, 0, 0))).toBe("2026-12-24");
    expect(localDay(undefined)).toBeNull();
    expect(localDay("n'importe quoi")).toBeNull();
  });

  it("oublie les rappels terminés depuis longtemps", () => {
    const now = Date.parse("2026-12-22T12:00:00Z");
    expect(keepReminder({ completed: false }, now)).toBe(true);
    expect(keepReminder({ completed: true, completionDate: "2026-12-20T12:00:00Z" }, now)).toBe(true);
    expect(keepReminder({ completed: true, completionDate: "2026-10-01T12:00:00Z" }, now)).toBe(false);
  });

  it("anniversaires avec ou sans année, sans contact vide", () => {
    expect(
      contactsOf([
        { fullName: " Léa Martin ", birthday: { year: 2005, month: 3, day: 2 } },
        { fullName: "Théo", birthday: { month: 12, day: 31 } },
        { fullName: "Zoé", birthday: { year: 1604, month: 1, day: 9 } },
        { fullName: "", birthday: { month: 1, day: 1 } },
        { fullName: "Sans date", birthday: null },
        { fullName: "théo", birthday: { month: 1, day: 1 } },
      ]),
    ).toEqual([
      { name: "Léa Martin", birthday: "2005-03-02" },
      { name: "Sans date", birthday: null },
      { name: "Théo", birthday: "12-31" },
      { name: "Zoé", birthday: "01-09" },
    ]);
    const people = [{ name: "léa", birthday: null }, { name: "Neil", birthday: null }];
    const contacts = [{ name: "Maya", birthday: null }, { name: "Neil", birthday: null }, { name: "Léa", birthday: "03-02" }];
    expect(newContacts(contacts, people).map((c) => c.name)).toEqual(["Léa", "Maya"]);
    expect(importedLabel({ added: 0, completed: 0 })).toBe("Tout était déjà à jour.");
    expect(importedLabel({ added: 2, completed: 1 })).toContain("2 fiches créées, 1 fiche complétée");
  });
});

describe("réglages et file", () => {
  it("un réglage illisible repart de zéro", () => {
    expect(parsePrefs("{oups")).toEqual(NO_PREFS);
    expect(parsePrefs('{"calendar":true}')).toEqual({ ...NO_PREFS, calendar: true });
  });

  it("une synchronisation demandée pendant une autre repart une seule fois", async () => {
    let runs = 0;
    const sync = coalesce(async () => ++runs === 1);
    expect(await Promise.all([sync(), sync(), sync()])).toEqual([true, true, true]);
    expect(runs).toBe(2);
  });
});
