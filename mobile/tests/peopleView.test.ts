import { describe, expect, it } from "vitest";
import { birthdayCountdown, birthdayIn, deletePersonText, findByName, groupsOf, nextBirthday, personHeroMeta, personSubtitle, relationPhrase, upcomingAge } from "../lib/peopleView";

describe("groupsOf", () => {
  it("liste les groupes une fois, triés", () => {
    expect(groupsOf([{ grp: "Gym" }, { grp: "famille" }, { grp: "Famille" }, { grp: null }, { grp: " " }])).toEqual(["famille", "Gym"]);
  });
});

describe("nextBirthday", () => {
  const people = [
    { name: "Zoé", birthday: "2004-01-23" },
    { name: "Théo", birthday: "2003-01-15" },
    { name: "Lina", birthday: null },
    { name: "Karim", birthday: "1980-06-01" },
  ];
  it("prend l'anniversaire le plus proche dans les 30 jours", () => {
    expect(nextBirthday(people, "2027-01-11")?.name).toBe("Théo");
    expect(nextBirthday(people, "2027-01-16")?.name).toBe("Zoé");
  });
  it("ne renvoie rien si aucun n'approche", () => {
    expect(nextBirthday(people, "2027-03-01")).toBeNull();
  });
});

describe("findByName", () => {
  const people = [{ name: "Léa Martin" }, { name: "Théo" }];
  it("retrouve une fiche sans casse ni accents, ou par le prénom", () => {
    expect(findByName(people, "lea martin")?.name).toBe("Léa Martin");
    expect(findByName(people, "Léa")?.name).toBe("Léa Martin");
    expect(findByName(people, "THÉO")?.name).toBe("Théo");
    expect(findByName(people, "Inès")).toBeNull();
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

describe("upcomingAge", () => {
  it("donne l'âge fêté au prochain anniversaire", () => {
    expect(upcomingAge("2005-01-23", "2027-01-11")).toBe(22);
    expect(upcomingAge("2005-01-05", "2027-01-11")).toBe(23);
    expect(upcomingAge("2005-01-11", "2027-01-11")).toBe(22);
  });
  it("rien sans année de naissance", () => {
    expect(upcomingAge("01-23", "2027-01-11")).toBeNull();
    expect(upcomingAge(null, "2027-01-11")).toBeNull();
  });
});

describe("birthdayIn", () => {
  it("dit quand tombe l'anniversaire s'il approche", () => {
    expect(birthdayIn("2005-01-23", "2027-01-11")).toBe("dans 12 jours");
    expect(birthdayIn("01-12", "2027-01-11")).toBe("demain");
    expect(birthdayIn("01-11", "2027-01-11")).toBe("aujourd'hui");
    expect(birthdayIn("2005-06-01", "2027-01-11")).toBeNull();
  });
});

describe("relationPhrase", () => {
  it("relie le type et le prénom en bon français", () => {
    expect(relationPhrase({ name: "Zoé", type: "en couple" })).toBe("En couple avec Zoé");
    expect(relationPhrase({ name: "Inès", type: "sœur" })).toBe("Sœur d’Inès");
    expect(relationPhrase({ name: "Karim", type: "collègue" })).toBe("Collègue de Karim");
    expect(relationPhrase({ name: "Léa", type: "ami avec" })).toBe("Ami avec Léa");
    expect(relationPhrase({ name: "Léa", type: "" })).toBe("Léa");
  });
});

describe("personSubtitle", () => {
  it("première relation puis groupe", () => {
    expect(personSubtitle({ grp: "Gym", relations: [{ name: "Zoé", type: "en couple" }] })).toBe("En couple avec Zoé · Gym");
    expect(personSubtitle({ grp: null, relations: [] })).toBe("");
  });

  it("ce que la personne est pour moi, sauf si elle est déjà « en couple avec… » (ELIO-49)", () => {
    expect(personSubtitle({ grp: "Gym", relations: [], relationToMe: "Amie" })).toBe("Amie · Gym");
    expect(personSubtitle({ grp: "Gym", relations: [{ name: "Théo", type: "en couple avec" }], relationToMe: "Amie" })).toBe("En couple avec Théo · Gym");
    expect(personSubtitle({ grp: null, relations: [{ name: "Tom", type: "frère de" }], relationToMe: "Ami" })).toBe("Ami");
    expect(personSubtitle({ grp: "ami", relations: [], relationToMe: "Ami" })).toBe("Ami");
    expect(personSubtitle({ grp: "Gym", relations: [{ name: "Tom", type: "frère de" }], relationToMe: null })).toBe("Frère de Tom · Gym");
  });
});

describe("personHeroMeta", () => {
  it("groupe, date courte et compte à rebours", () => {
    expect(personHeroMeta({ grp: "Gym", birthday: "2005-01-23" }, "2027-01-11")).toBe("Gym · 23 janv., dans 12 jours");
    expect(personHeroMeta({ grp: null, birthday: "06-01" }, "2027-01-11")).toBe("1er juin");
    expect(personHeroMeta({ grp: "Famille", birthday: null }, "2027-01-11")).toBe("Famille");
  });

  it("commence par la relation pour l'utilisateur (ELIO-49)", () => {
    expect(personHeroMeta({ grp: "Gym", birthday: "2005-01-23", relationToMe: "Amie" }, "2027-01-11")).toBe("Amie · Gym · 23 janv., dans 12 jours");
    expect(personHeroMeta({ grp: "Famille", birthday: null, relationToMe: "famille" }, "2027-01-11")).toBe("famille");
    expect(personHeroMeta({ grp: null, birthday: null, relationToMe: " " }, "2027-01-11")).toBe("");
  });
});

describe("upcomingAge et 29 février", () => {
  it("compte l'âge fêté le 28 février les années non bissextiles", () => {
    expect(upcomingAge("2004-02-29", "2027-02-28")).toBe(23);
    expect(upcomingAge("2004-02-29", "2027-12-31")).toBe(24);
    expect(birthdayIn("2004-02-29", "2027-02-27")).toBe("demain");
  });
  it("une année de naissance future ne donne pas d'âge", () => {
    expect(upcomingAge("2030-05-01", "2027-01-11")).toBeNull();
  });
});

describe("deletePersonText", () => {
  it("prévient que l'import des Contacts peut recréer une fiche avec anniversaire", () => {
    expect(deletePersonText({ birthday: "03-12" })).toContain("réimportes");
    expect(deletePersonText({ birthday: null })).toContain("son nom peut rester dans tes notes et dans d'autres fiches");
    expect(deletePersonText({ birthday: null })).not.toContain("réimportes");
  });
});
