import { describe, expect, it } from "vitest";
import { relevantPeople } from "@/lib/conversation";
import { datesBlock, easter, importantDates, Region, regionOf } from "@/lib/dates";
import { ProfilePatch } from "@/lib/profile";
import { CANTONS, schoolPeriods } from "@/lib/school-holidays";
import { addDays } from "@/lib/time";

const region = (country: Region["country"], area: string | null = null, student = false): Region => ({ country, area, student });
const year = (r: Region, y = 2027) => importantDates(r, `${y}-01-01`, `${y}-12-31`);
const when = (r: Region, title: string, y = 2027) => year(r, y).find((d) => d.title === title)?.start;

describe("fêtes", () => {
  it("la fête des mères et celle des pères suivent le pays", () => {
    const both = (r: Region, y?: number) => [when(r, "Fête des mères", y), when(r, "Fête des pères", y)];
    expect(both(region("CH"))).toEqual(["2027-05-09", "2027-06-06"]);
    expect(both(region("FR"))).toEqual(["2027-05-30", "2027-06-20"]);
    expect(both(region("BE"))).toEqual(["2027-05-09", "2027-06-13"]);
    expect(both(region("LU"))).toEqual(["2027-06-13", "2027-10-03"]);
    expect(both(region("CH", "TI"))).toEqual(["2027-05-09", "2027-03-19"]);
    // Pays inconnu : on ne devine pas.
    expect(both(region("XX"))).toEqual([undefined, undefined]);
  });

  it("en France, la fête des mères laisse la place à la Pentecôte", () => {
    expect(when(region("FR"), "Fête des mères", 2026)).toBe("2026-05-31");
    // Pentecôte le 31 mai 2020 et le 28 mai 2023.
    expect(when(region("FR"), "Fête des mères", 2020)).toBe("2020-06-07");
    expect(when(region("FR"), "Fête des mères", 2023)).toBe("2023-06-04");
  });

  it("Pâques", () => {
    expect([2024, 2025, 2026, 2027, 2028, 2038].map(easter)).toEqual(["2024-03-31", "2025-04-20", "2026-04-05", "2027-03-28", "2028-04-16", "2038-04-25"]);
  });
});

describe("jours fériés", () => {
  const off = (r: Region) => year(r).filter((d) => d.kind === "ferie").map((d) => d.start.slice(5));
  it("dépendent du canton", () => {
    expect(off(region("CH", "GE"))).toEqual(["01-01", "03-26", "03-29", "05-06", "05-17", "08-01", "09-09", "12-25", "12-31"]);
    expect(off(region("CH", "VD"))).toEqual(["01-01", "01-02", "03-26", "03-29", "05-06", "05-17", "08-01", "09-20", "12-25"]);
    expect(off(region("CH", "NE"))).toEqual(["01-01", "03-01", "03-26", "05-01", "05-06", "08-01", "12-25"]);
  });
  it("sans canton, seulement ce qui est férié partout", () => {
    expect(off(region("CH"))).toEqual(["01-01", "05-06", "08-01", "12-25"]);
  });
  it("France", () => {
    expect(off(region("FR"))).toEqual(["01-01", "03-29", "05-01", "05-06", "05-08", "05-17", "07-14", "08-15", "11-01", "11-11", "12-25"]);
  });
});

describe("vacances scolaires", () => {
  it("seulement pour qui étudie", () => {
    expect(year(region("CH", "VD")).some((d) => d.kind === "vacances")).toBe(false);
    const vd = year(region("CH", "VD", true)).filter((d) => d.kind === "vacances");
    expect(vd.map((d) => [d.title, d.start, d.end])).toEqual([
      ["Vacances de Noël", "2026-12-24", "2027-01-10"],
      ["Vacances de février", "2027-02-06", "2027-02-14"],
      ["Vacances de printemps", "2027-03-26", "2027-04-11"],
      ["Vacances d'été", "2027-07-03", "2027-08-22"],
      ["Vacances d'automne", "2027-10-09", "2027-10-24"],
      ["Vacances de Noël", "2027-12-24", "2028-01-09"],
    ]);
    expect(year(region("CH", "NE", true)).some((d) => d.title === "Vacances de mars")).toBe(true);
  });

  it("les données tiennent debout : 26 cantons, dates réelles, dans l'ordre, sans chevauchement", () => {
    expect(CANTONS).toHaveLength(26);
    for (const [country, area] of [...CANTONS.map((c) => ["CH", c]), ["FR", "A"], ["FR", "B"], ["FR", "C"]]) {
      const periods = schoolPeriods(country, area);
      periods.forEach((s, i) => {
        for (const d of [s.start, s.end]) expect(addDays(d, 0), `${area} ${s.name}`).toBe(d);
        const days = (Date.parse(s.end) - Date.parse(s.start)) / 86_400_000 + 1;
        expect(days, `${area} ${s.name}`).toBeGreaterThanOrEqual(4);
        expect(days, `${area} ${s.name}`).toBeLessThanOrEqual(75);
        if (i) expect(periods[i - 1].end < s.start, `${area} ${s.name}`).toBe(true);
      });
    }
  });
});

describe("région", () => {
  it("se règle par PATCH /api/profile, sans canton inventé", () => {
    expect(ProfilePatch.safeParse({ settings: { region: region("CH", "GE", true) } }).success).toBe(true);
    for (const bad of [region("CH", "A"), region("FR", "GE"), region("BE", "GE"), { country: "ZZ", area: null, student: false }]) {
      expect(ProfilePatch.safeParse({ settings: { region: bad } }).success).toBe(false);
    }
  });
  it("à défaut, le pays vient du fuseau", () => {
    expect(regionOf({}, "Europe/Paris")).toEqual(region("FR"));
    expect(regionOf({}, "Asia/Tokyo")).toEqual(region("XX"));
    expect(regionOf({ region: region("CH", "GE", true) }, "Europe/Paris").area).toBe("GE");
  });
  it("donne les dates à Claude une fois la région connue", () => {
    expect(datesBlock({}, "Europe/Zurich", "2026-12-23")).toBe("");
    const text = datesBlock({ region: region("CH", "NE") }, "Europe/Zurich", "2026-12-23");
    expect(text).toContain("Vacances de mars du 2027-02-27 au 2027-03-07");
    expect(text).toContain("Fête des mères le 2027-05-09");
  });
});

it("un grand carnet n'est pas envoyé en entier à Claude : les personnes nommées passent d'abord", () => {
  const people = Array.from({ length: 300 }, (_, i) => ({ name: `Contact${i} Nom`, updated_at: `2026-01-01T00:00:${String(i % 60).padStart(2, "0")}Z` }));
  people.push({ name: "Zoé Martin", updated_at: "2020-01-01" });
  const out = relevantPeople(people, "Resto avec zoe samedi");
  expect(out).toHaveLength(80);
  expect(out[0].name).toBe("Zoé Martin");
  expect(relevantPeople(people.slice(0, 5), "")).toHaveLength(5);
});
