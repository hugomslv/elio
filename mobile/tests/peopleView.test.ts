import { describe, expect, it } from "vitest";
import { birthdayCountdown, findByName, groupsOf, nextBirthday } from "../lib/peopleView";

describe("groupsOf", () => {
  it("liste les groupes une fois, triés", () => {
    expect(groupsOf([{ grp: "Gym" }, { grp: "famille" }, { grp: "Famille" }, { grp: null }, { grp: " " }])).toEqual(["famille", "Gym"]);
  });
});

describe("nextBirthday", () => {
  const people = [
    { name: "Maya", birthday: "2004-01-23" },
    { name: "Neil", birthday: "2003-01-15" },
    { name: "Leyla", birthday: null },
    { name: "Marc", birthday: "1980-06-01" },
  ];
  it("prend l'anniversaire le plus proche dans les 30 jours", () => {
    expect(nextBirthday(people, "2027-01-11")?.name).toBe("Neil");
    expect(nextBirthday(people, "2027-01-16")?.name).toBe("Maya");
  });
  it("ne renvoie rien si aucun n'approche", () => {
    expect(nextBirthday(people, "2027-03-01")).toBeNull();
  });
});

describe("findByName", () => {
  const people = [{ name: "Léa Martin" }, { name: "Neil" }];
  it("retrouve une fiche sans casse ni accents, ou par le prénom", () => {
    expect(findByName(people, "lea martin")?.name).toBe("Léa Martin");
    expect(findByName(people, "Léa")?.name).toBe("Léa Martin");
    expect(findByName(people, "NEIL")?.name).toBe("Neil");
    expect(findByName(people, "Amsa")).toBeNull();
  });
});

describe("birthdayCountdown", () => {
  it("écrit le compte à rebours court", () => {
    expect(birthdayCountdown("2004-01-23", "2027-01-11")).toBe("J-12");
    expect(birthdayCountdown("2004-01-12", "2027-01-11")).toBe("Demain");
    expect(birthdayCountdown("2004-01-11", "2027-01-11")).toBe("Aujourd'hui");
    expect(birthdayCountdown("2004-03-11", "2027-01-11")).toBeNull();
    expect(birthdayCountdown(null, "2027-01-11")).toBeNull();
  });
});
