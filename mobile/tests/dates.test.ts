import { describe, expect, it } from "vitest";
import { AREAS, dateNudges, marksBetween, parseDates, reminderKinds, type DateNudgeInput, type ImportantDate } from "../lib/dates";
import { DEFAULT_NUDGES, MAX_DATE_NUDGES, MAX_NUDGES, planNudges, zonedMs } from "../lib/nudgeLogic";
import { parseBirthday, showBirthday, splitList } from "../lib/personForm";

const tz = "Europe/Zurich";
const at = (date: string, time = "10:00") => zonedMs(date, time, tz);
const one = (kind: ImportantDate["kind"], key: string, title: string, start: string, end = start): ImportantDate => ({ kind, key, title, start, end });
const meres = one("fete", "meres", "Fête des mères", "2027-05-09");
const run = (dates: ImportantDate[], over: Partial<DateNudgeInput> = {}) =>
  dateNudges({ dates, people: [], now: at("2026-12-23"), tz, prefs: DEFAULT_NUDGES, ...over });

describe("dateNudges", () => {
  it("fête des mères : une semaine avant, puis le jour même", () => {
    expect(run([meres])).toMatchObject([
      { at: at("2027-05-02"), title: "Fête des mères dans 1 semaine", body: "C'est le 09.05. Tu veux lui préparer quelque chose ?" },
      { at: at("2027-05-09"), title: "C'est la fête des mères" },
    ]);
  });

  it("jour férié : le dernier jour où faire ses courses", () => {
    const easter = [one("ferie", "feries", "Vendredi saint", "2027-03-26"), one("ferie", "feries", "Lundi de Pâques", "2027-03-29"), one("ferie", "feries", "Fête nationale", "2027-08-01")];
    // Le 1er août 2027 tombe un dimanche : rien à annoncer.
    expect(run(easter).map((n) => [n.at, n.title])).toEqual([
      [at("2027-03-25"), "Demain, c'est férié"],
      [at("2027-03-27"), "Lundi, c'est férié"],
    ]);
  });

  it("vacances : une semaine avant, et la veille de la reprise", () => {
    const out = run([one("vacances", "vacances", "Vacances de février", "2027-02-06", "2027-02-14")]);
    expect(out.map((n) => [n.at, n.title])).toEqual([
      [at("2027-01-30"), "Vacances de février dans 1 semaine"],
      [at("2027-02-14"), "Demain, c'est la reprise"],
    ]);
    expect(out[0].body).toContain("Du 06.02 au 14.02");
  });

  it("se coupe en tout, par type, et respecte les heures calmes", () => {
    expect(run([meres], { prefs: { ...DEFAULT_NUDGES, on: false } })).toEqual([]);
    expect(run([meres], { prefs: { ...DEFAULT_NUDGES, dates: false } })).toEqual([]);
    expect(run([meres], { prefs: { ...DEFAULT_NUDGES, datesOff: ["meres"] } })).toEqual([]);
    expect(run([meres], { prefs: { ...DEFAULT_NUDGES, quietTo: "11:30" } })[0].at).toBe(at("2027-05-02", "11:30"));
  });

  it("anniversaires : J-14 et jour J, sur la bonne année, sans date illisible", () => {
    const people = [
      { id: "a", name: "Léa", birthday: "2004-01-10" },
      { id: "b", name: "Tom", birthday: null },
      { id: "c", name: "Zoé", birthday: "13-40" },
    ];
    expect(run([], { people }).map((n) => [n.at, n.title, n.url])).toEqual([
      [at("2026-12-27"), "Anniversaire de Léa dans 2 semaines", "/people"],
      [at("2027-01-10"), "Anniversaire de Léa", "/people"],
    ]);
  });
});

it("une semaine chargée n'efface pas les dates lointaines, et la limite d'iOS tient", () => {
  const events = Array.from({ length: 14 }, (_, h) => ({ title: `E${h}`, time: `${String(8 + h).padStart(2, "0")}:00`, end: `${String(8 + h).padStart(2, "0")}:50`, kind: "fixed" as const }));
  const days = Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-${23 + i}`, events, tasks: [] }));
  const many = Array.from({ length: 30 }, (_, i) => ({ ...meres, start: `20${27 + i}-05-09`, end: `20${27 + i}-05-09` }));
  const input = { days, now: at("2026-12-23", "06:00"), tz, prefs: DEFAULT_NUDGES, snoozes: {}, morningTime: "07:00", eveningTime: "21:00", serverPush: false };
  const out = planNudges({ ...input, dates: run(many) });
  expect(out).toHaveLength(MAX_NUDGES);
  expect(out.filter((n) => n.id.includes(".date."))).toHaveLength(MAX_DATE_NUDGES);
  expect(new Set(out.map((n) => n.id)).size).toBe(MAX_NUDGES);
});

it("marksBetween : ce qui touche la semaine, Noël une seule fois", () => {
  const dates = [one("vacances", "vacances", "Vacances de Noël", "2026-12-24", "2027-01-10"), one("fete", "noel", "Noël", "2026-12-25"), one("ferie", "feries", "Noël", "2026-12-25"), meres];
  expect(marksBetween(dates, "2026-12-21", "2026-12-27").map((m) => [m.title, m.when])).toEqual([
    ["Vacances de Noël", "24.12 au 10.01"],
    ["Noël", "Ven. 25 déc."],
  ]);
  expect(reminderKinds(dates).map((k) => k.key)).toEqual(["noel", "meres", "feries", "vacances"]);
  expect(parseDates("{oups")).toBeNull();
  expect(AREAS.CH!.options).toHaveLength(26);
});

describe("formulaire de la fiche", () => {
  it("lit un anniversaire comme on l'écrit", () => {
    expect(["12.3.2004", "12/03", "1.12.", "29.02", " "].map((s) => parseBirthday(s, 2026))).toEqual(["2004-03-12", "03-12", "12-01", "02-29", null]);
    expect(["31.02", "29.02.2003", "12.13", "mars", "1.1.2030"].map((s) => parseBirthday(s, 2026))).toEqual(Array(5).fill(undefined));
    expect(parseBirthday(showBirthday("2004-03-12"))).toBe("2004-03-12");
    expect(showBirthday("03-12")).toBe("12.03");
  });
  it("découpe une liste", () => {
    expect(splitList("Escalade, sushis,, Escalade ", /,/, 80)).toEqual(["Escalade", "sushis"]);
  });
});
