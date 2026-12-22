import { beforeEach, describe, expect, it, vi } from "vitest";

// Lecture du flux iCal : délai borné et contenu vérifié (ELIO-38, I1).
const net = vi.hoisted(() => ({ safeFetch: vi.fn() }));
vi.mock("@/lib/safeFetch", () => ({ safeFetch: net.safeFetch, UnsafeUrl: class extends Error {} }));

const { listSchool, SCHOOL_TIMEOUT_MS } = await import("@/lib/hyperplanning");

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
