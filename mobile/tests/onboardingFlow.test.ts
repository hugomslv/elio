import { describe, expect, it } from "vitest";
import {
  DEMO_CARDS,
  DEMO_DURATION,
  DEMO_FINAL,
  DEMO_PHRASE,
  DEMO_TIMING,
  demoState,
  FIRST_MESSAGE_MAX,
  firstMessageIssue,
  firstMessageMood,
  nextStep,
  notificationsView,
  ONBOARDING_STEPS,
  recapSubtitle,
  recapTitle,
  stepLabel,
  stepNumber,
  stepProgress,
  stepRoute,
} from "../lib/onboarding";
import type { PermissionState } from "../lib/pushLogic";

describe("parcours", () => {
  it("enchaîne les huit écrans dans l'ordre voulu", () => {
    expect(ONBOARDING_STEPS).toEqual(["bienvenue", "prenom", "rythme", "lieu", "agendas", "proches", "notifications", "message"]);
    expect(nextStep("bienvenue")).toBe("prenom");
    expect(nextStep("agendas")).toBe("proches");
    expect(nextStep("notifications")).toBe("message");
    expect(nextStep("message")).toBeNull();
  });

  it("donne l'adresse de chaque écran", () => {
    expect(stepRoute("bienvenue")).toBe("/onboarding");
    expect(stepRoute("prenom")).toBe("/onboarding/name");
    expect(stepRoute("notifications")).toBe("/onboarding/notifications");
    expect(new Set(ONBOARDING_STEPS.map(stepRoute)).size).toBe(ONBOARDING_STEPS.length);
  });

  it("numérote, remplit la barre et la décrit pour VoiceOver", () => {
    expect(stepNumber("bienvenue")).toBe(1);
    expect(stepNumber("message")).toBe(8);
    expect(stepProgress("bienvenue")).toBeCloseTo(1 / 8);
    expect(stepProgress("message")).toBe(1);
    const values = ONBOARDING_STEPS.map(stepProgress);
    expect([...values].sort((a, b) => a - b)).toEqual(values);
    expect(stepLabel("rythme")).toBe("Étape 3 sur 8");
  });
});

describe("démo de bienvenue", () => {
  const typingEnd = DEMO_TIMING.start + DEMO_PHRASE.length * DEMO_TIMING.perChar;
  const cardsStart = typingEnd + DEMO_TIMING.think;

  it("part d'un écran vide, mascotte au repos", () => {
    expect(demoState(0)).toEqual({ typed: 0, cards: 0, mood: "repos" });
    expect(demoState(-50)).toEqual({ typed: 0, cards: 0, mood: "repos" });
  });

  it("écrit la phrase pendant que la mascotte écoute", () => {
    const mid = demoState(DEMO_TIMING.start + 10 * DEMO_TIMING.perChar);
    expect(mid).toEqual({ typed: 10, cards: 0, mood: "ecoute" });
  });

  it("réfléchit, puis range les cartes une à une", () => {
    expect(demoState(typingEnd)).toEqual({ typed: DEMO_PHRASE.length, cards: 0, mood: "reflechit" });
    expect(demoState(cardsStart).cards).toBe(1);
    expect(demoState(cardsStart).mood).toBe("content");
    expect(demoState(cardsStart + DEMO_TIMING.perCard).cards).toBe(2);
    expect(demoState(cardsStart + 10 * DEMO_TIMING.perCard).cards).toBe(DEMO_CARDS.length);
  });

  it("finit tout rangé, mascotte au repos (état montré si « Réduire les animations »)", () => {
    expect(DEMO_FINAL).toEqual({ typed: DEMO_PHRASE.length, cards: 3, mood: "repos" });
    expect(demoState(DEMO_DURATION + 5000)).toEqual(DEMO_FINAL);
    expect(demoState(Number.NaN)).toEqual(DEMO_FINAL);
  });

  it("range un rendez-vous, une tâche et une personne", () => {
    expect(DEMO_CARDS.map((c) => c.kind)).toEqual(["event", "task", "person"]);
  });
});

describe("notifications", () => {
  const perm = (p: Partial<PermissionState>): PermissionState => ({ status: "undetermined", granted: false, canAskAgain: true, ...p });

  it("ne propose rien quand l'appareil ne peut pas en recevoir", () => {
    expect(notificationsView(false, perm({ granted: true, status: "granted" }))).toBe("unavailable");
  });

  it("propose d'activer si jamais demandé", () => {
    expect(notificationsView(true, perm({}))).toBe("ask");
    expect(notificationsView(true, null)).toBe("ask");
  });

  it("reconnaît une autorisation déjà donnée, même provisoire", () => {
    expect(notificationsView(true, perm({ granted: true, status: "granted" }))).toBe("on");
    expect(notificationsView(true, perm({ provisional: true }))).toBe("on");
  });

  it("renvoie vers les Réglages après un refus", () => {
    expect(notificationsView(true, perm({ status: "denied", canAskAgain: false }))).toBe("off");
    expect(notificationsView(true, perm({ canAskAgain: false }))).toBe("off");
  });
});

describe("premier message", () => {
  it("refuse un message vide ou trop long", () => {
    expect(firstMessageIssue("   ")).toMatch(/au moins/);
    expect(firstMessageIssue("x".repeat(FIRST_MESSAGE_MAX + 1))).toMatch(/long/);
    expect(firstMessageIssue("  dentiste jeudi 14h ")).toBeNull();
  });

  it("donne l'humeur de la mascotte", () => {
    expect(firstMessageMood({ sending: false, sent: false, failed: false })).toBe("ecoute");
    expect(firstMessageMood({ sending: true, sent: false, failed: false })).toBe("reflechit");
    expect(firstMessageMood({ sending: false, sent: true, failed: false })).toBe("content");
    expect(firstMessageMood({ sending: false, sent: false, failed: true })).toBe("repos");
  });

  it("titre le récapitulatif", () => {
    expect(recapTitle([])).toBe("C'est noté");
    expect(recapTitle([{ kind: "task", label: "Appeler mamie" }])).toBe("J'ai rangé 1 chose");
    expect(
      recapTitle([
        { kind: "event", label: "Dentiste, 7.1 à 14:00" },
        { kind: "person", label: "Léa" },
      ]),
    ).toBe("J'ai rangé 2 choses");
  });

  it("n'annonce un rangement dans le sous-titre que si quelque chose a été rangé", () => {
    expect(recapSubtitle([])).not.toMatch(/agenda/);
    expect(recapSubtitle([{ kind: "task", label: "Appeler mamie" }])).toMatch(/agenda et ta to-do/);
  });
});
