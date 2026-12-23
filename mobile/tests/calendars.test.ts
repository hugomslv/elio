import { describe, expect, it } from "vitest";
import {
  gmailAvailable,
  googleAvailable,
  accountOf,
  calendarOutcome,
  calendarOutcomeMessage,
  connectedCalendars,
  feedsDownText,
  icalIssue,
  icloudIssue,
  isSchoolLabel,
  isOutlookStartLink,
  normalizeAppPassword,
} from "../lib/calendars";
import type { CalendarsStatus } from "../lib/types";

const status = (over: Partial<CalendarsStatus> = {}): CalendarsStatus => ({
  primary: "google",
  google: { connected: true },
  accounts: [],
  hyperplanningConnected: false,
  available: { icloud: true, outlook: true },
  ...over,
});

describe("iCloud", () => {
  it("nettoie et vérifie le mot de passe pour app", () => {
    expect(normalizeAppPassword(" ABCD-efgh-ijkl-mnop\n")).toBe("abcd-efgh-ijkl-mnop");
    expect(icloudIssue("joe@icloud.com", "ABCD-EFGH-IJKL-MNOP")).toBeNull();
    expect(icloudIssue("joe", "abcd-efgh-ijkl-mnop")).toContain("identifiant Apple");
    expect(icloudIssue("joe@icloud.com", "MonMotDePasse1!")).toContain("mot de passe pour app");
  });
});

describe("agendas reliés", () => {
  it("liste ceux qu'on peut choisir comme principal", () => {
    expect(connectedCalendars(null)).toEqual([]);
    expect(connectedCalendars(status())).toEqual(["google"]);
    const s = status({
      google: { connected: false },
      accounts: [
        { provider: "outlook", account: "joe@outlook.com", primary: true },
        { provider: "icloud", account: null, primary: false },
      ],
    });
    expect(connectedCalendars(s)).toEqual(["icloud", "outlook"]);
    expect(accountOf(s, "outlook")).toBe("joe@outlook.com");
    expect(accountOf(s, "icloud")).toBe("");
    expect(accountOf(status(), "icloud")).toBeUndefined();
  });
});

describe("retour de la connexion Outlook", () => {
  it("lit le statut renvoyé par le serveur", () => {
    expect(calendarOutcome({ type: "success", url: "elio://calendar-connected?provider=outlook&status=connected" })).toBe("connected");
    expect(calendarOutcome({ type: "success", url: "elio://calendar-connected?provider=outlook&status=expired" })).toBe("expired");
    expect(calendarOutcome({ type: "success", url: "elio://calendar-connected?status=bizarre" })).toBe("error");
    expect(calendarOutcome({ type: "cancel" })).toBe("cancelled");
    expect(calendarOutcomeMessage("connected")).toBeNull();
    expect(calendarOutcomeMessage("cancelled")).toContain("annulée");
  });

  it("n'ouvre que le lien de départ du serveur d'Elio", () => {
    const api = "https://elio.vercel.app";
    expect(isOutlookStartLink("https://elio.vercel.app/api/microsoft/start?t=abc", api)).toBe(true);
    expect(isOutlookStartLink("https://evil.example/api/microsoft/start?t=abc", api)).toBe(false);
    expect(isOutlookStartLink("https://elio.vercel.app/api/microsoft/start", api)).toBe(false);
    expect(isOutlookStartLink("pas une url", api)).toBe(false);
  });
});

describe("googleAvailable", () => {
  const status = (google?: boolean): CalendarsStatus => ({
    primary: null,
    google: { connected: false },
    accounts: [],
    hyperplanningConnected: false,
    available: { google, icloud: false, outlook: false },
  });
  it("suit le serveur", () => {
    expect(googleAvailable(status(false))).toBe(false);
    expect(googleAvailable(status(true))).toBe(true);
  });
  it("ne sait pas encore sans réponse", () => {
    expect(googleAvailable(null)).toBeNull();
  });
  it("propose Google avec un serveur plus ancien, sans le champ", () => {
    expect(googleAvailable(status(undefined))).toBe(true);
  });
});

describe("gmailAvailable", () => {
  const status = (gmail?: boolean) => ({ available: { google: true, gmail, icloud: false, outlook: false } }) as CalendarsStatus;
  it("suit le serveur, et reste caché sans réponse claire", () => {
    expect(gmailAvailable(status(true))).toBe(true);
    expect(gmailAvailable(status(false))).toBe(false);
    expect(gmailAvailable(status(undefined))).toBe(false);
    expect(gmailAvailable(null)).toBeNull();
  });
});

describe("liens iCal (ELIO-52)", () => {
  it("vérifie le nom et le lien avant l'envoi", () => {
    expect(icalIssue(" ", "https://moodle.ch/cal.ics")).toMatch(/nom/);
    expect(icalIssue("x".repeat(41), "https://moodle.ch/cal.ics")).toMatch(/trop long/);
    expect(icalIssue("Moodle", "moodle.ch/cal.ics")).toMatch(/https/);
    expect(icalIssue("Moodle", " webcal://moodle.ch/cal.ics ")).toBeNull();
    expect(icalIssue("Moodle", "https://moodle.ch/cal.ics")).toBeNull();
  });

  it("reconnaît le lien de l'école, quelle que soit l'écriture", () => {
    expect(isSchoolLabel("École")).toBe(true);
    expect(isSchoolLabel(" ecole ")).toBe(true);
    expect(isSchoolLabel("Écoles")).toBe(false);
  });

  it("dit quels liens ne répondent pas, et parle de HyperPlanning avec un ancien serveur", () => {
    expect(feedsDownText(null)).toBeNull();
    expect(feedsDownText({ schoolUnavailable: false, unavailableFeeds: [] })).toBeNull();
    expect(feedsDownText({ schoolUnavailable: true })).toBe("HyperPlanning ne répond pas : tes cours n'apparaissent pas pour l'instant.");
    expect(feedsDownText({ schoolUnavailable: true, unavailableFeeds: ["Gym"] })).toBe(
      "«\u00a0Gym\u00a0» ne répond pas : ses événements n'apparaissent pas pour l'instant.",
    );
    expect(feedsDownText({ schoolUnavailable: true, unavailableFeeds: ["École", "Gym", "Moodle"] })).toBe(
      "«\u00a0École\u00a0», «\u00a0Gym\u00a0» et «\u00a0Moodle\u00a0» ne répondent pas : leurs événements n'apparaissent pas pour l'instant.",
    );
  });
});
