import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as real from "@/lib/legal";
import type { Legal } from "@/lib/legal";

const FILLED: Legal = {
  nom: "Léa Exemple",
  forme: "Personne physique",
  adresse: "Rue de l'Exemple 1, 1000 Lausanne, Suisse",
  email: "aide@exemple.test",
  for: "Lausanne",
  version: "5 janvier 2027",
  regionBase: "à Zurich, en Suisse",
  sauvegardes: "7 jours",
  listeAttente: "12 mois après l'ouverture",
  protection: "Leurs contrats les obligent à protéger tes données au moins aussi bien que cette page.",
};
const EMPTY = Object.fromEntries(Object.keys(FILLED).map((k) => [k, ""])) as unknown as Legal;

const PAGES = ["confidentialite", "mentions-legales", "cgv", "aide"] as const;

/** Rend les vraies pages avec ces informations d'éditeur. */
async function render(legal: Legal): Promise<Record<(typeof PAGES)[number], string>> {
  vi.resetModules();
  // Vrai module importé en haut du fichier : le charger ici, pendant quatre imports en parallèle, le rendait parfois incomplet.
  vi.doMock("@/lib/legal", () => ({
    ...real,
    LEGAL: legal,
    legalReady: (l: Legal = legal) => real.legalReady(l),
    missingLegal: (l: Legal = legal) => real.missingLegal(l),
  }));
  const pages = await Promise.all([
    import("@/app/(site)/confidentialite/page"),
    import("@/app/(site)/mentions-legales/page"),
    import("@/app/(site)/cgv/page"),
    import("@/app/(site)/aide/page"),
  ]);
  return Object.fromEntries(PAGES.map((name, i) => [name, renderToStaticMarkup(createElement(pages[i].default))])) as never;
}

/** Services éteints en version 1, et ce qui les allume. */
const SWITCHES = {
  GOOGLE_CLIENT_ID: "id",
  GOOGLE_CLIENT_SECRET: "secret",
  GMAIL_ENABLED: "1",
  MICROSOFT_CLIENT_ID: "id",
  MICROSOFT_CLIENT_SECRET: "secret",
  ICLOUD_ENABLED: "1",
  TELEGRAM_BOT_TOKEN: "jeton",
  TELEGRAM_WEBHOOK_SECRET: "secret",
  CALENDAR_SECRET_KEY: "0".repeat(64),
};
const setSwitches = (on: boolean) => {
  for (const [name, value] of Object.entries(SWITCHES)) vi.stubEnv(name, on ? value : "");
};

beforeEach(() => {
  vi.stubEnv("BILLING_ENABLED", "");
  setSwitches(false);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.doUnmock("@/lib/legal");
});

describe("pages légales", () => {
  it("rempli, aucun « À compléter » ne reste, avec ou sans abonnement", async () => {
    for (const billing of ["", "1"]) {
      vi.stubEnv("BILLING_ENABLED", billing);
      const html = await render(FILLED);
      for (const page of PAGES) expect(html[page], page).not.toMatch(/compléter|class="todo"|undefined/i);
      expect(html["mentions-legales"]).toContain("Léa Exemple");
      expect(html.aide).toContain("mailto:aide@exemple.test");
    }
  });

  it("rempli, les pages légales entrent dans le sitemap", async () => {
    await render(FILLED);
    const { INDEXED_PAGES } = await import("@/lib/site");
    expect(INDEXED_PAGES).toEqual(["/", "/confidentialite", "/aide", "/mentions-legales", "/cgv"]);
  });

  it("vide, ce qui manque se voit, et rien n'entre dans le sitemap", async () => {
    const html = await render(EMPTY);
    for (const page of PAGES) expect(html[page], page).toContain("[À compléter");
    expect((await import("@/lib/site")).INDEXED_PAGES).toEqual(["/"]);
  });

  it("IDE et TVA ne s'affichent que s'ils existent", async () => {
    expect((await render(FILLED))["mentions-legales"]).not.toMatch(/IDE|TVA/);
    expect((await render({ ...FILLED, ide: "CHE-123.456.789", tva: "CHE-123.456.789 TVA" }))["mentions-legales"]).toMatch(/IDE : CHE[\s\S]*TVA : CHE/);
  });

  it("version gratuite : ni prix, ni essai, ni Stripe ; la vente revient avec BILLING_ENABLED", async () => {
    const free = await render(FILLED);
    for (const page of PAGES) expect(free[page], page).not.toMatch(/CHF|Stripe|essai gratuit|Conditions générales de vente/i);
    vi.stubEnv("BILLING_ENABLED", "1");
    const sale = await render(FILLED);
    expect(sale.cgv).toMatch(/Conditions générales de vente[\s\S]*CHF/);
    expect(sale.confidentialite).toContain("Stripe");
  });

  it("la confidentialité dit ce qu'Apple exige, et garde les ancres ouvertes par le site et l'app", async () => {
    const html = await render(FILLED);
    for (const id of ["donnees", "ia", "ia-tableau", "prestataires", "duree", "suppression", "droits", "mesure", "chat"]) expect(html.confidentialite).toContain(`id="${id}"`);
    for (const name of ["Supabase", "Vercel", "Anthropic", "Resend", "Expo", "Apple", "HyperPlanning", "PostHog"]) expect(html.confidentialite).toContain(name);
    // Brief du matin (ELIO-55) : ville et trajet gardés, envoyés à Claude, et les deux services publics interrogés.
    for (const name of ["Open-Meteo", "transport.opendata.ch"]) expect(html.confidentialite).toContain(name);
    expect(html.confidentialite).toMatch(/id="brief"[\s\S]*coordonnées/);
    expect(html.confidentialite).toContain("ta ville et ton trajet habituel en train, si tu les as donnés");
    expect(html["mentions-legales"]).toMatch(/id="donnees"[\s\S]*href="\/confidentialite"/);
  });

  it("dit que le tableau de bord demande l'accord pour l'IA, le garde dans le compte et permet de le retirer", async () => {
    const html = (await render(FILLED)).confidentialite;
    expect(html).toMatch(/id="ia-tableau"[\s\S]*avant le premier[\s\S]*serveur refuse tout message venu du tableau[\s\S]*Retirer mon accord/);
  });

  it("ne parle de Google, Gmail, Outlook, iCloud et Telegram que s'ils sont allumés", async () => {
    const names = /Google|Gmail|Outlook|Microsoft|iCloud|Telegram/;
    expect((await render(FILLED)).confidentialite).not.toMatch(names);
    setSwitches(true);
    const html = (await render(FILLED)).confidentialite;
    for (const name of ["Google Agenda, Outlook, iCloud", "Gmail et Telegram sont alors coupés", "Google, Microsoft, Telegram"]) expect(html).toContain(name);
  });

  it("dit la vérité sur le chiffrement (HyperPlanning en clair) et sur ce qui reste d'une fiche effacée", async () => {
    const off = (await render(FILLED)).confidentialite;
    expect(off).toContain("Le lien de ton horaire HyperPlanning et tes autres liens iCal y sont gardés tels quels, sans ce chiffrement");
    expect(off).not.toContain("Les accès à tes agendas");
    expect(off).toMatch(/peut rester dans tes notes et dans d(&#x27;|')autres fiches/);
    setSwitches(true);
    expect((await render(FILLED)).confidentialite).toContain("Les accès à tes agendas (Google Agenda, Outlook, iCloud) sont chiffrés");
  });

  it("ouvertes par l'app, les pages ne mènent qu'à des pages sans menu", async () => {
    vi.resetModules();
    const { default: InAppLayout } = await import("@/app/(app)/layout");
    const { default: InAppPage, generateStaticParams } = await import("@/app/(app)/dans-app/[page]/page");
    const linked = new Set<string>();
    for (const billing of ["", "1"]) {
      vi.stubEnv("BILLING_ENABLED", billing);
      for (const params of generateStaticParams()) {
        const page = await InAppPage({ params: Promise.resolve(params) });
        const html = renderToStaticMarkup(createElement(InAppLayout, null, page));
        expect(html, params.page).not.toMatch(/<header|<footer|<nav|consent/);
        for (const [, href] of html.matchAll(/href="(\/[^"]*)"/g)) linked.add(href);
      }
    }
    expect([...linked].sort()).toEqual(["/aide?app=1", "/aide?app=1#supprimer", "/cgv?app=1", "/confidentialite?app=1", "/confidentialite?app=1#ia"]);
  });
});
