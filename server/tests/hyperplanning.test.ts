import { beforeEach, describe, expect, it, vi } from "vitest";

// Lecture du flux iCal : délai borné et contenu vérifié (ELIO-38, I1).
const net = vi.hoisted(() => ({ safeFetch: vi.fn() }));
vi.mock("@/lib/safeFetch", () => ({ safeFetch: net.safeFetch, UnsafeUrl: class extends Error {} }));

const { busyFromIcs, listSchool, SCHOOL_TIMEOUT_MS } = await import("@/lib/hyperplanning");
const { mergeFeedEvents, tagFeedEvents } = await import("@/lib/icalFeeds-core");
const ical = (await import("node-ical")).default;

const ICS = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:c1
SUMMARY:Maths
DTSTART:20270104T080000Z
DTEND:20270104T100000Z
END:VEVENT
END:VCALENDAR`;
const from = Date.parse("2027-01-01T00:00:00Z");
const to = Date.parse("2027-02-01T00:00:00Z");

beforeEach(() => net.safeFetch.mockReset());

describe("listSchool", () => {
  it("lit les cours avec un délai borné", async () => {
    net.safeFetch.mockResolvedValue(new Response(ICS));
    expect(await listSchool("https://hp.example/ical", from, to)).toEqual([
      { id: "hp:c1", title: "Maths", kind: "school", start: Date.parse("2027-01-04T08:00:00Z"), end: Date.parse("2027-01-04T10:00:00Z") },
    ]);
    const init = net.safeFetch.mock.calls[0][1] as RequestInit;
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(SCHOOL_TIMEOUT_MS).toBeLessThanOrEqual(10_000);
  });

  it("refuse un contenu qui n'est pas un iCal (page d'erreur, maintenance)", async () => {
    net.safeFetch.mockResolvedValue(new Response("<html>Maintenance</html>"));
    await expect(listSchool("https://hp.example/ical", from, to)).rejects.toThrow("agenda iCal");
  });

  it("remonte une erreur HTTP ou réseau", async () => {
    net.safeFetch.mockResolvedValueOnce(new Response("", { status: 503 }));
    await expect(listSchool("https://hp.example/ical", from, to)).rejects.toThrow("503");
    net.safeFetch.mockRejectedValueOnce(new Error("The operation was aborted due to timeout"));
    await expect(listSchool("https://hp.example/ical", from, to)).rejects.toThrow("timeout");
  });

  it("sans lien, aucun cours et aucun appel", async () => {
    expect(await listSchool(null, from, to)).toEqual([]);
    expect(net.safeFetch).not.toHaveBeenCalled();
  });
});

describe("busyFromIcs : répétitions, journées entières, disponibilités (ELIO-52)", () => {
  const cal = (...events: string[]) => ical.sync.parseICS(`BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${events.join("\r\n")}\r\nEND:VCALENDAR`);
  const ev = (...lines: string[]) => ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");
  const z = (iso: string) => Date.parse(iso);
  const dec = (from: string, to: string, data: ReturnType<typeof cal>, tz?: string) => busyFromIcs(data, z(from), z(to), tz);
  const GYM = ev(
    "UID:gym",
    "SUMMARY:Gym",
    "DTSTART;TZID=Europe/Zurich:20261201T180000",
    "DTEND;TZID=Europe/Zurich:20261201T193000",
    "RRULE:FREQ=WEEKLY;BYDAY=TU",
    "EXDATE;TZID=Europe/Zurich:20261222T180000",
  );
  const MOVED = ev(
    "UID:gym",
    "RECURRENCE-ID;TZID=Europe/Zurich:20261215T180000",
    "SUMMARY:Gym décalé",
    "DTSTART;TZID=Europe/Zurich:20261216T120000",
    "DTEND;TZID=Europe/Zurich:20261216T130000",
  );

  it("déroule une répétition hebdomadaire commencée avant la période, avec son fuseau, un id par occurrence", () => {
    const out = dec("2026-12-28T00:00:00Z", "2027-01-12T00:00:00Z", cal(GYM));
    expect(out).toEqual([
      { id: "hp:gym:2026-12-29T17:00:00.000Z", title: "Gym", kind: "school", start: z("2026-12-29T17:00:00Z"), end: z("2026-12-29T18:30:00Z") },
      { id: "hp:gym:2027-01-05T17:00:00.000Z", title: "Gym", kind: "school", start: z("2027-01-05T17:00:00Z"), end: z("2027-01-05T18:30:00Z") },
    ]);
  });

  it("respecte EXDATE et RECURRENCE-ID (occurrence retirée, occurrence déplacée)", () => {
    const out = dec("2026-12-07T00:00:00Z", "2026-12-28T00:00:00Z", cal(GYM, MOVED));
    expect(out.map((b) => [b.title, new Date(b.start).toISOString(), b.id])).toEqual([
      ["Gym", "2026-12-08T17:00:00.000Z", "hp:gym:2026-12-08T17:00:00.000Z"],
      ["Gym décalé", "2026-12-16T11:00:00.000Z", "hp:gym:2026-12-15T17:00:00.000Z"],
    ]);
  });

  it("garde une occurrence seule (RECURRENCE-ID sans sa série dans le flux) : invitation à une seule séance", () => {
    const out = dec("2026-12-07T00:00:00Z", "2026-12-28T00:00:00Z", cal(MOVED));
    expect(out).toEqual([
      { id: "hp:gym:2026-12-15T17:00:00.000Z", title: "Gym décalé", kind: "school", start: z("2026-12-16T11:00:00Z"), end: z("2026-12-16T12:00:00Z") },
    ]);
    // Avec sa série, elle n'apparaît qu'une fois, à sa nouvelle place.
    expect(dec("2026-12-07T00:00:00Z", "2026-12-28T00:00:00Z", cal(MOVED, GYM)).filter((b) => b.title === "Gym décalé")).toHaveLength(1);
  });

  it("gère INTERVAL, COUNT et UNTIL, en jours, mois et années", () => {
    const daily = ev("UID:d", "SUMMARY:D", "DTSTART:20270101T080000Z", "DTEND:20270101T090000Z", "RRULE:FREQ=DAILY;INTERVAL=2;COUNT=3");
    const monthly = ev("UID:m", "SUMMARY:M", "DTSTART:20270115T080000Z", "DTEND:20270115T090000Z", "RRULE:FREQ=MONTHLY;UNTIL=20270320T000000Z");
    const yearly = ev("UID:y", "SUMMARY:Y", "DTSTART:20250110T080000Z", "DTEND:20250110T090000Z", "RRULE:FREQ=YEARLY");
    const out = dec("2027-01-01T00:00:00Z", "2027-12-31T00:00:00Z", cal(daily, monthly, yearly));
    const days = (t: string) => out.filter((b) => b.title === t).map((b) => new Date(b.start).toISOString().slice(0, 10));
    expect(days("D")).toEqual(["2027-01-01", "2027-01-03", "2027-01-05"]);
    expect(days("M")).toEqual(["2027-01-15", "2027-02-15", "2027-03-15"]);
    expect(days("Y")).toEqual(["2027-01-10"]);
  });

  it("une heure sans fuseau est lue dans celui de l'utilisateur (Europe/Zurich par défaut)", () => {
    const float = cal(ev("UID:f", "SUMMARY:F", "DTSTART:20270104T080000", "DTEND:20270104T090000"));
    expect(dec("2027-01-01T00:00:00Z", "2027-01-10T00:00:00Z", float)[0].start).toBe(z("2027-01-04T07:00:00Z"));
    expect(dec("2027-01-01T00:00:00Z", "2027-01-10T00:00:00Z", float, "America/New_York")[0].start).toBe(z("2027-01-04T13:00:00Z"));
  });

  it("ignore les journées entières, les événements disponibles et les annulés", () => {
    const out = dec(
      "2027-01-01T00:00:00Z",
      "2027-01-31T00:00:00Z",
      cal(
        ev("UID:a", "SUMMARY:Vacances", "DTSTART;VALUE=DATE:20270104", "DTEND;VALUE=DATE:20270109"),
        ev("UID:r", "SUMMARY:Semaine projet", "DTSTART;VALUE=DATE:20270111", "DTEND;VALUE=DATE:20270112", "RRULE:FREQ=WEEKLY;COUNT=3"),
        ev("UID:t", "SUMMARY:Permanence", "DTSTART:20270105T080000Z", "DTEND:20270105T090000Z", "TRANSP:TRANSPARENT"),
        ev("UID:c", "SUMMARY:Annulé", "DTSTART:20270106T080000Z", "DTEND:20270106T090000Z", "STATUS:CANCELLED"),
        ev("UID:o", "SUMMARY:Maths", "DTSTART:20270107T080000Z", "DTEND:20270107T090000Z", "TRANSP:OPAQUE"),
      ),
    );
    expect(out.map((b) => b.title)).toEqual(["Maths"]);
  });

  it("deux flux qui partagent une répétition gardent toutes ses occurrences une fois fusionnés", () => {
    const busy = dec("2026-12-07T00:00:00Z", "2026-12-28T00:00:00Z", cal(GYM));
    expect(mergeFeedEvents([tagFeedEvents({ label: "Gym" }, busy), tagFeedEvents({ label: "Club" }, busy)])).toHaveLength(busy.length);
    expect(busy).toHaveLength(2);
  });
});
