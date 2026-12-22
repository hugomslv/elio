import { afterEach, describe, expect, it, vi } from "vitest";

// Google Agenda : sur 90 jours, la liste peut dépasser une page ; on suit nextPageToken (ELIO-38).
vi.mock("@/lib/gcal", () => ({ accessToken: async () => "tok" }));
const { listBusy } = await import("@/lib/calendars/google");

const acc = { refreshToken: "rt", calendarId: "primary" } as never;
const ev = (id: string, h: number) => ({
  id,
  summary: id,
  start: { dateTime: `2027-01-04T${String(h).padStart(2, "0")}:00:00+01:00` },
  end: { dateTime: `2027-01-04T${String(h + 1).padStart(2, "0")}:00:00+01:00` },
});

afterEach(() => vi.unstubAllGlobals());

describe("google listBusy", () => {
  it("lit toutes les pages", async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        urls.push(url);
        const token = new URL(url).searchParams.get("pageToken");
        const body = token ? { items: [ev("b", 10)] } : { items: [ev("a", 8)], nextPageToken: "p2" };
        return new Response(JSON.stringify(body), { status: 200 });
      }),
    );
    const busy = await listBusy(acc, Date.parse("2027-01-01"), Date.parse("2027-04-01"));
    expect(busy.map((b) => b.id)).toEqual(["a", "b"]);
    expect(urls).toHaveLength(2);
    expect(new URL(urls[1]).searchParams.get("pageToken")).toBe("p2");
  });

  it("s'arrête après un nombre borné de pages", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ items: [ev("x", 9)], nextPageToken: "encore" }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    await listBusy(acc, Date.parse("2027-01-01"), Date.parse("2027-04-01"));
    expect(fetch).toHaveBeenCalledTimes(4);
  });
});
