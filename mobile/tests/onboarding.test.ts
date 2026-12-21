import { describe, expect, it, vi } from "vitest";
import {
  cleanFirstName,
  cleanIcalUrl,
  dayPreview,
  formatDuration,
  fromMinutes,
  isValidTime,
  nearestSlot,
  onboardingSync,
  profilePatch,
  rhythmIssue,
  shouldShowOnboarding,
  spokenTime,
  stepSlot,
  timeSlots,
  toMinutes,
  withTimeout,
} from "../lib/onboarding";

describe("créneaux de 30 min", () => {
  it("couvre toute la journée par défaut", () => {
    const all = timeSlots();
    expect(all).toHaveLength(48);
    expect(all[0]).toBe("00:00");
    expect(all[1]).toBe("00:30");
    expect(all.at(-1)).toBe("23:30");
  });
  it("respecte les bornes, incluses", () => {
    expect(timeSlots("06:00", "08:00")).toEqual(["06:00", "06:30", "07:00", "07:30", "08:00"]);
  });
  it("part du premier multiple du pas", () => {
    expect(timeSlots("07:10", "08:00")).toEqual(["07:30", "08:00"]);
  });
  it("vide si les bornes sont invalides ou inversées", () => {
    expect(timeSlots("09:00", "08:00")).toEqual([]);
    expect(timeSlots("9h", "10:00")).toEqual([]);
  });
  it("conversions minutes ↔ HH:MM", () => {
    expect(toMinutes("07:30")).toBe(450);
    expect(fromMinutes(450)).toBe("07:30");
    expect(toMinutes("24:00")).toBeNaN();
  });
  it("arrondit au créneau le plus proche et avance d'un cran", () => {
    const slots = timeSlots("06:00", "09:00");
    expect(nearestSlot("07:10", slots)).toBe("07:00");
    expect(nearestSlot("07:20", slots)).toBe("07:30");
    expect(stepSlot("07:00", slots, 1)).toBe("07:30");
    expect(stepSlot("07:00", slots, -1)).toBe("06:30");
    expect(stepSlot("09:00", slots, 1)).toBe("09:00");
    expect(stepSlot("06:00", slots, -1)).toBe("06:00");
  });
});

describe("validation des heures", () => {
  it("format HH:MM", () => {
    expect(isValidTime("07:30")).toBe(true);
    expect(isValidTime("7:30")).toBe(false);
    expect(isValidTime("23:60")).toBe(false);
  });
  it("accepte un rythme cohérent", () => {
    expect(rhythmIssue({ dayStart: "07:00", dayEnd: "23:00", morningTime: "07:30" })).toBeNull();
  });
  it("refuse un coucher avant le réveil", () => {
    expect(rhythmIssue({ dayStart: "08:00", dayEnd: "07:00", morningTime: "08:00" })).toMatch(/après ton réveil/);
    expect(rhythmIssue({ dayStart: "08:00", dayEnd: "08:00", morningTime: "08:00" })).toMatch(/après ton réveil/);
  });
  it("refuse une journée trop courte", () => {
    expect(rhythmIssue({ dayStart: "08:00", dayEnd: "12:00", morningTime: "08:00" })).toMatch(/6 heures/);
  });
  it("la to-do du matin tombe pendant la journée", () => {
    expect(rhythmIssue({ dayStart: "08:00", dayEnd: "22:00", morningTime: "07:00" })).toMatch(/to-do du matin/);
    expect(rhythmIssue({ dayStart: "08:00", dayEnd: "22:00", morningTime: "22:00" })).toMatch(/to-do du matin/);
  });
  it("heure mal formée", () => {
    expect(rhythmIssue({ dayStart: "8h", dayEnd: "22:00", morningTime: "08:00" })).toMatch(/HH:MM/);
  });
});

describe("afficher l'introduction ?", () => {
  it("nouveau compte sans prénom : oui", () => {
    expect(shouldShowOnboarding({ profileLoaded: true, firstName: null, done: false })).toBe(true);
    expect(shouldShowOnboarding({ profileLoaded: true, firstName: "  ", done: false })).toBe(true);
  });
  it("prénom déjà connu : non", () => {
    expect(shouldShowOnboarding({ profileLoaded: true, firstName: "Léa", done: false })).toBe(false);
  });
  it("déjà terminée ou passée : non", () => {
    expect(shouldShowOnboarding({ profileLoaded: true, firstName: null, done: true })).toBe(false);
  });
  it("profil pas encore lu : non", () => {
    expect(shouldShowOnboarding({ profileLoaded: false, firstName: null, done: false })).toBe(false);
  });
  it("« Revoir l'introduction » : toujours", () => {
    expect(shouldShowOnboarding({ profileLoaded: true, firstName: "Léa", done: true, replay: true })).toBe(true);
  });
  it("déjà vue sur un autre appareil du compte : non, même sans prénom", () => {
    expect(shouldShowOnboarding({ profileLoaded: true, firstName: null, done: false, onboarded: true })).toBe(false);
    expect(shouldShowOnboarding({ profileLoaded: true, firstName: null, done: false, onboarded: false })).toBe(true);
  });
});

describe("drapeau local et drapeau du compte", () => {
  it("le compte l'a vue ailleurs : on le retient ici", () => {
    expect(onboardingSync(false, true)).toBe("remember");
    expect(onboardingSync(true, true)).toBe("none");
  });
  it("vue ici seulement : on le dit au serveur, sauf s'il ne connaît pas encore ce drapeau", () => {
    expect(onboardingSync(true, false)).toBe("upload");
    expect(onboardingSync(true, undefined)).toBe("none");
  });
  it("vue nulle part : rien", () => {
    expect(onboardingSync(false, false)).toBe("none");
    expect(onboardingSync(false, undefined)).toBe("none");
  });
});

describe("corps du PATCH /api/profile", () => {
  it("prénom nettoyé", () => {
    expect(profilePatch({ firstName: "  Léa   Marie " })).toEqual({ first_name: "Léa Marie" });
    expect(cleanFirstName("   ")).toEqual({ error: expect.any(String) });
    expect(cleanFirstName("a".repeat(51))).toEqual({ error: expect.stringMatching(/trop long/) });
  });
  it("introduction faite", () => {
    expect(profilePatch({ onboarded: true })).toEqual({ onboarded: true });
    expect(profilePatch({ firstName: "Léa" })).not.toHaveProperty("onboarded");
  });
  it("n'envoie pas un prénom vide", () => {
    expect(profilePatch({ firstName: " " })).toEqual({});
  });
  it("rythme et mode de déplacement dans settings", () => {
    expect(
      profilePatch({ rhythm: { dayStart: "07:30", dayEnd: "23:00", morningTime: "08:00" }, moveMode: "ask" }),
    ).toEqual({ settings: { dayStart: "07:30", dayEnd: "23:00", morningTime: "08:00", moveMode: "ask" } });
  });
  it("seulement ce qui change", () => {
    expect(profilePatch({ rhythm: { dayEnd: "23:00" } })).toEqual({ settings: { dayEnd: "23:00" } });
    expect(profilePatch({})).toEqual({});
  });
  it("ignore une heure mal formée", () => {
    expect(profilePatch({ rhythm: { dayStart: "7h" } })).toEqual({});
  });
  it("lien HyperPlanning : nettoyé, webcal → https, vide → suppression", () => {
    expect(profilePatch({ hyperplanningUrl: " https://ecole.ch/hp/ical.ics " })).toEqual({
      hyperplanning_url: "https://ecole.ch/hp/ical.ics",
    });
    expect(profilePatch({ hyperplanningUrl: "webcal://ecole.ch/a.ics" })).toEqual({ hyperplanning_url: "https://ecole.ch/a.ics" });
    expect(profilePatch({ hyperplanningUrl: "" })).toEqual({ hyperplanning_url: null });
    expect(cleanIcalUrl("WEBCALS://x.ch/a")).toBe("https://x.ch/a");
  });
});

describe("attente du profil au lancement", () => {
  it("laisse passer une réponse à temps", async () => {
    await expect(withTimeout(Promise.resolve("ok"), 50)).resolves.toBe("ok");
  });
  it("transmet l'erreur d'origine", async () => {
    await expect(withTimeout(Promise.reject(new Error("réseau")), 50)).rejects.toThrow("réseau");
  });
  it("abandonne un réseau qui ne répond pas", async () => {
    vi.useFakeTimers();
    try {
      const pending = withTimeout(new Promise(() => {}), 6000);
      const check = expect(pending).rejects.toThrow("timeout");
      await vi.advanceTimersByTimeAsync(6000);
      await check;
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("aperçu de la journée", () => {
  it("durées et heures dites comme à l'oral", () => {
    expect(formatDuration(900)).toBe("15 h");
    expect(formatDuration(930)).toBe("15 h 30");
    expect(spokenTime("07:30")).toBe("7 h 30");
    expect(spokenTime("08:00")).toBe("8 h");
  });
  it("positions sur 24 h et résumé", () => {
    const preview = dayPreview({ dayStart: "06:00", dayEnd: "22:00", morningTime: "07:30" });
    expect(preview).toEqual({
      start: 0.25,
      end: 22 / 24,
      morning: 7.5 / 24,
      summary: "Je place tes tâches dans ces 16 h. Ta to-do arrive à 7 h 30.",
    });
  });
  it("rien pour un rythme invalide", () => {
    expect(dayPreview({ dayStart: "22:00", dayEnd: "06:00", morningTime: "07:00" })).toBeNull();
  });
});
