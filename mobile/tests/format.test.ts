import { describe, expect, it } from "vitest";
import {
  birthdayBadge,
  birthdayParts,
  daysUntilBirthday,
  formatDuration,
  frenchDate,
  frenchDayMonth,
  frenchShortDayMonth,
  frenchShortDate,
  frenchWeekdayDate,
  initials,
  isIsoDate,
  localIsoDate,
  greeting,
  localTime,
  matchesQuery,
} from "../lib/format";

describe("frenchDate", () => {
  it("écrit le jour et le mois en français avec une majuscule", () => {
    expect(frenchDate("2026-12-21")).toBe("Lundi 21 décembre");
    expect(frenchDate("2026-08-15")).toBe("Samedi 15 août");
    expect(frenchDate("2027-02-28")).toBe("Dimanche 28 février");
  });

  it("écrit « 1er » pour le premier du mois", () => {
    expect(frenchDate("2027-01-01")).toBe("Vendredi 1er janvier");
  });

  it("formate jour et mois sans l'année", () => {
    expect(frenchDayMonth("2004-03-09")).toBe("9 mars");
    expect(frenchDayMonth("1999-05-01")).toBe("1er mai");
  });

  it("donne la date locale de l'appareil", () => {
    expect(localIsoDate(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

describe("anniversaires", () => {
  it("compte les jours jusqu'au prochain anniversaire", () => {
    expect(daysUntilBirthday("2004-12-21", "2026-12-21")).toBe(0);
    expect(daysUntilBirthday("2004-12-22", "2026-12-21")).toBe(1);
    expect(daysUntilBirthday("2004-01-10", "2026-12-21")).toBe(20);
    expect(daysUntilBirthday("2004-12-20", "2026-12-21")).toBe(364);
  });

  it("fête le 29 février le 28 les années non bissextiles", () => {
    expect(daysUntilBirthday("2004-02-29", "2027-02-27")).toBe(1);
    expect(daysUntilBirthday("2004-02-29", "2028-02-27")).toBe(2);
  });

  it("n'affiche un badge que sous 30 jours", () => {
    expect(birthdayBadge(null, "2026-12-21")).toBeNull();
    expect(birthdayBadge("2000-12-21", "2026-12-21")).toBe("Anniv. aujourd'hui");
    expect(birthdayBadge("2000-12-22", "2026-12-21")).toBe("Anniv. demain");
    expect(birthdayBadge("2000-01-19", "2026-12-21")).toBe("Anniv. dans 29 jours");
    expect(birthdayBadge("2000-01-20", "2026-12-21")).toBeNull();
  });
});

describe("avatars", () => {
  it("prend les initiales du premier et du dernier mot", () => {
    expect(initials("Léa Martin")).toBe("LM");
    expect(initials("  zoé ")).toBe("Z");
    expect(initials("Jean Paul Dupont")).toBe("JD");
    expect(initials("")).toBe("?");
  });

});

describe("recherche et durées", () => {
  const lea = { name: "Léa Martin", grp: "Famille", interests: ["escalade", "Thé"] };

  it("ignore accents et casse", () => {
    expect(matchesQuery(lea, "lea")).toBe(true);
    expect(matchesQuery(lea, "FAMI")).toBe(true);
    expect(matchesQuery(lea, "thé")).toBe(true);
    expect(matchesQuery(lea, "  ")).toBe(true);
    expect(matchesQuery(lea, "tom")).toBe(false);
  });

  it("formate les durées", () => {
    expect(formatDuration(30)).toBe("30 min");
    expect(formatDuration(60)).toBe("1 h");
    expect(formatDuration(95)).toBe("1 h 35");
  });
});

describe("greeting", () => {
  it("suit l'heure de la journée", () => {
    expect(greeting(7)).toBe("Bonjour");
    expect(greeting(12)).toBe("Bon après-midi");
    expect(greeting(19)).toBe("Bonsoir");
    expect(greeting(23)).toBe("Bonne nuit");
    expect(greeting(3)).toBe("Bonne nuit");
  });
});

describe("localTime", () => {
  it("formate HH:MM avec zéros", () => {
    expect(localTime(new Date(2026, 11, 21, 8, 5))).toBe("08:05");
  });
});

describe("frenchWeekdayDate", () => {
  it("abrège le jour de la semaine et le mois (récap de Parler)", () => {
    expect(frenchWeekdayDate("2022-01-18")).toBe("mar. 18 janv.");
    expect(frenchWeekdayDate("2027-02-01")).toBe("lun. 1er févr.");
    expect(frenchWeekdayDate("2026-12-27")).toBe("dim. 27 déc.");
  });

  it("isIsoDate n'accepte que les vraies dates", () => {
    expect(isIsoDate("2027-01-18")).toBe(true);
    expect(isIsoDate("2027-02-31")).toBe(false);
    expect(isIsoDate("18.1")).toBe(false);
  });
});

describe("frenchShortDate", () => {
  it("abrège le mois pour tenir sur une ligne", () => {
    expect(frenchShortDate("2027-01-11")).toBe("Lundi 11 janv.");
    expect(frenchShortDate("2026-12-01")).toBe("Mardi 1er déc.");
    expect(frenchShortDate("2027-05-21")).toBe("Vendredi 21 mai");
  });
});

describe("anniversaires sans année (« MM-JJ »)", () => {
  it("se lisent comme les dates complètes", () => {
    expect(birthdayParts("01-23")).toEqual({ year: null, month: 1, day: 23 });
    expect(birthdayParts("2004-01-23")).toEqual({ year: 2004, month: 1, day: 23 });
    expect(birthdayParts("bientôt")).toBeNull();
    expect(frenchDayMonth("03-09")).toBe("9 mars");
    expect(frenchShortDayMonth("2004-01-23")).toBe("23 janv.");
    expect(daysUntilBirthday("01-23", "2027-01-11")).toBe(12);
    expect(daysUntilBirthday("n'importe quoi", "2027-01-11")).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("anniversaires : dates impossibles et 29 février", () => {
  it("refuse un mois ou un jour hors limites", () => {
    expect(birthdayParts("13-01")).toBeNull();
    expect(birthdayParts("2004-00-10")).toBeNull();
    expect(birthdayParts("04-31")).toBeNull();
    expect(birthdayParts("02-30")).toBeNull();
    expect(frenchDayMonth("13-01")).toBe("13-01");
    expect(daysUntilBirthday("2004-04-31", "2027-01-11")).toBe(Number.POSITIVE_INFINITY);
  });
  it("garde le 29 février, fêté le 28 les années non bissextiles", () => {
    expect(birthdayParts("02-29")).toEqual({ year: null, month: 2, day: 29 });
    expect(daysUntilBirthday("02-29", "2027-02-27")).toBe(1);
    expect(daysUntilBirthday("2004-02-29", "2028-02-28")).toBe(1);
    expect(daysUntilBirthday("02-29", "2027-03-01")).toBe(365);
  });
});
