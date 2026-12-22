import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
};
const EMPTY = Object.fromEntries(Object.keys(FILLED).map((k) => [k, ""])) as unknown as Legal;

const PAGES = ["confidentialite", "mentions-legales", "cgv", "aide"] as const;

/** Rend les vraies pages avec ces informations d'éditeur. */
async function render(legal: Legal): Promise<Record<(typeof PAGES)[number], string>> {
  vi.resetModules();
  vi.doMock("@/lib/legal", async (original) => {
    const real = await original<typeof import("@/lib/legal")>();
    return { ...real, LEGAL: legal, legalReady: (l: Legal = legal) => real.legalReady(l), missingLegal: (l: Legal = legal) => real.missingLegal(l) };
  });
  const pages = await Promise.all([
    import("@/app/(site)/confidentialite/page"),
    import("@/app/(site)/mentions-legales/page"),
    import("@/app/(site)/cgv/page"),
    import("@/app/(site)/aide/page"),
  ]);
  return Object.fromEntries(PAGES.map((name, i) => [name, renderToStaticMarkup(createElement(pages[i].default))])) as never;
}

beforeEach(() => vi.stubEnv("BILLING_ENABLED", ""));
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
    for (const id of ["donnees", "ia", "prestataires", "duree", "suppression", "droits", "mesure", "chat"]) expect(html.confidentialite).toContain(`id="${id}"`);
    for (const name of ["Supabase", "Vercel", "Anthropic", "Resend", "Expo", "Apple", "Google", "Microsoft", "Telegram", "PostHog"]) expect(html.confidentialite).toContain(name);
    expect(html["mentions-legales"]).toMatch(/id="donnees"[\s\S]*href="\/confidentialite"/);
  });
});
