import { describe, expect, it } from "vitest";
import {
  birthdaysOf, coalesce, importedLabel, isMarked, keepReminder, localDay, markOf, NO_PREFS, ownEvents, parsePrefs, photoOf, planWrites, userChanges, type NativeEvent,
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
    const mine = ownEvents([native(A, 5), native(A, 2, { id: "copie" }), other, native(B, 1, { url: "https://example.com" })], USER, W);
    expect([...mine.keys()]).toEqual([A]);
    expect(mine.get(A)!.id).toBe("copie");
    expect(isMarked(other.url)).toBe(true);
    expect(photoOf([native(A, 5), other, native(B, 1, { id: "perso", url: null })]).map((e) => e.id)).toEqual(["perso"]);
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
      birthdaysOf([
        { fullName: " Léa Martin ", birthday: { year: 2005, month: 3, day: 2 } },
        { fullName: "Neil", birthday: { month: 12, day: 31 } },
        { fullName: "Maya", birthday: { year: 1604, month: 1, day: 9 } },
        { fullName: "", birthday: { month: 1, day: 1 } },
        { fullName: "Sans date", birthday: null },
      ]),
    ).toEqual([
      { name: "Léa Martin", birthday: "2005-03-02" },
      { name: "Neil", birthday: "12-31" },
      { name: "Maya", birthday: "01-09" },
    ]);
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
