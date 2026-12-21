import { describe, expect, it } from "vitest";
import { buildEvent, escapeText, foldLine, icsDate, parseBusy } from "@/lib/calendars/ics";

const H = 3_600_000;
const from = Date.parse("2026-12-20T00:00:00Z");
const to = Date.parse("2026-12-31T00:00:00Z");

const cal = (...events: string[][]) =>
  ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Test//FR", ...events.flatMap((e) => ["BEGIN:VEVENT", ...e, "END:VEVENT"]), "END:VCALENDAR"].join("\r\n");

describe("génération ics", () => {
  it("écrit un événement complet en UTC, avec UID et DTSTAMP, en CRLF", () => {
    const ics = buildEvent(
      { uid: "u-1@elio", title: "Dentiste; Dr Muller, cabinet", start: Date.parse("2026-12-22T09:00:00Z"), end: Date.parse("2026-12-22T10:00:00Z") },
      Date.parse("2026-12-21T08:30:15.123Z"),
    );
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Elio//Agenda//FR\r\n")).toBe(true);
    expect(ics.endsWith("END:VEVENT\r\nEND:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("UID:u-1@elio\r\n");
    expect(ics).toContain("DTSTAMP:20261221T083015Z\r\n");
    expect(ics).toContain("DTSTART:20261222T090000Z\r\nDTEND:20261222T100000Z\r\n");
    expect(ics).toContain("SUMMARY:Dentiste\\; Dr Muller\\, cabinet\r\n");
    expect(ics).not.toContain("X-ELIO-TASK");
    expect(ics.split("\r\n").filter((l) => l && !/^[A-Z-]+[:;]/.test(l))).toEqual([]);
  });

  it("marque les tâches d'Elio et relit ce qu'il écrit", async () => {
    const start = Date.parse("2026-12-23T14:00:00Z");
    const ics = buildEvent({ uid: "t@elio", title: "Réviser l'examen\nchapitre 3", start, end: start + H, taskId: "task-42", description: "Ajouté par Elio" });
    expect(ics).toContain("X-ELIO-TASK:task-42");
    expect(ics).toContain("DESCRIPTION:Ajouté par Elio");
    expect(await parseBusy([ics], from, to, "icloud")).toEqual([
      { id: "task-42", title: "Réviser l'examen\nchapitre 3", kind: "flexible", start, end: start + H },
    ]);
  });

  it("échappe et plie les lignes longues sans couper un caractère", () => {
    expect(escapeText("a\\b;c,d\ne")).toBe("a\\\\b\\;c\\,d\\ne");
    // Injection de lignes par un titre : CR seul, CRLF, séparateurs Unicode et caractères de contrôle.
    expect(escapeText("x\rEND:VEVENT\r\nBEGIN:VALARM\u2028y\u0000\u001b")).toBe("x\\nEND:VEVENT\\nBEGIN:VALARM\\ny");
    const ics = buildEvent({ uid: "u@elio", title: "a\rDTSTART:19700101T000000Z", start: 0, end: 3_600_000 }, 0);
    expect(ics.split(/\r\n|\r|\n/).filter((l) => l.startsWith("DTSTART"))).toEqual(["DTSTART:19700101T000000Z"]);
    expect(ics).toContain("SUMMARY:a\\nDTSTART:19700101T000000Z\r\n");
    const folded = foldLine(`SUMMARY:${"é".repeat(60)}`);
    for (const line of folded.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, "")).toBe(`SUMMARY:${"é".repeat(60)}`);
    expect(icsDate(Date.parse("2027-01-02T03:04:05.678Z"))).toBe("20270102T030405Z");
  });
});

describe("lecture ics", () => {
  it("garde les créneaux occupés, ignore journées entières, transparents, annulés et hors période", async () => {
    const text = cal(
      ["UID:a", "DTSTAMP:20261221T000000Z", "DTSTART:20261222T090000Z", "DTEND:20261222T100000Z", "SUMMARY:Cours de conduite"],
      ["UID:b", "DTSTAMP:20261221T000000Z", "DTSTART;VALUE=DATE:20261224", "DTEND;VALUE=DATE:20261225", "SUMMARY:Réveillon"],
      ["UID:c", "DTSTAMP:20261221T000000Z", "DTSTART:20261222T120000Z", "DTEND:20261222T130000Z", "TRANSP:TRANSPARENT", "SUMMARY:Peut-être"],
      ["UID:d", "DTSTAMP:20261221T000000Z", "DTSTART:20261222T150000Z", "DTEND:20261222T160000Z", "STATUS:CANCELLED", "SUMMARY:Annulé"],
      ["UID:e", "DTSTAMP:20261221T000000Z", "DTSTART:20270115T090000Z", "DTEND:20270115T100000Z", "SUMMARY:Trop tard"],
      ["UID:f", "DTSTAMP:20261221T000000Z", "DTSTART;TZID=Europe/Zurich:20261223T080000", "DTEND;TZID=Europe/Zurich:20261223T093000", "SUMMARY:Gym"],
    );
    const busy = await parseBusy([text, "pas un ics"], from, to, "icloud");
    expect(busy.map((b) => [b.id, b.title, b.kind, new Date(b.start).toISOString()])).toEqual([
      ["icloud:a", "Cours de conduite", "fixed", "2026-12-22T09:00:00.000Z"],
      ["icloud:f", "Gym", "fixed", "2026-12-23T07:00:00.000Z"],
    ]);
  });

  it("déplie une répétition, sans les dates exclues", async () => {
    const text = cal([
      "UID:r",
      "DTSTAMP:20261221T000000Z",
      "DTSTART:20261221T070000Z",
      "DTEND:20261221T080000Z",
      "RRULE:FREQ=DAILY;COUNT=4",
      "EXDATE:20261223T070000Z",
      "SUMMARY:Footing",
    ]);
    const busy = await parseBusy([text], from, to, "icloud");
    expect(busy.map((b) => new Date(b.start).toISOString().slice(0, 10))).toEqual(["2026-12-21", "2026-12-22", "2026-12-24"]);
    expect(new Set(busy.map((b) => b.id)).size).toBe(3);
  });

  it("lit les occurrences déjà dépliées par le serveur (RECURRENCE-ID)", async () => {
    const text = cal(
      ["UID:x", "DTSTAMP:20261221T000000Z", "RECURRENCE-ID:20261221T070000Z", "DTSTART:20261221T070000Z", "DTEND:20261221T080000Z", "SUMMARY:Cours"],
      ["UID:x", "DTSTAMP:20261221T000000Z", "RECURRENCE-ID:20261222T070000Z", "DTSTART:20261222T090000Z", "DTEND:20261222T100000Z", "SUMMARY:Cours"],
    );
    const busy = await parseBusy([text], from, to, "icloud");
    expect(busy.map((b) => new Date(b.start).toISOString())).toEqual(["2026-12-21T07:00:00.000Z", "2026-12-22T09:00:00.000Z"]);
  });
});
