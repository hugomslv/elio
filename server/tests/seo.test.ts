import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { faq as faqItems, homeJsonLd, INDEXED_PAGES, llmsTxt, pageMetadata } from "@/lib/site";
import { legalReady } from "@/lib/legal";
import { config, proxy } from "@/proxy";

vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }) }));

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://elio.test/"));
afterEach(() => vi.unstubAllEnvs());

const runsProxy = (url: string) => unstable_doesMiddlewareMatch({ config, nextConfig: {}, url });

describe("proxy.ts", () => {
  it("laisse les fichiers des moteurs hors de l'authentification", () => {
    for (const path of ["/robots.txt", "/sitemap.xml", "/llms.txt", "/opengraph-image", "/landing/today.webp"]) expect(runsProxy(path), path).toBe(false);
    for (const path of ["/compte", "/api/people", "/api/waitlist"]) expect(runsProxy(path), path).toBe(true);
  });

  it("ouvre les pages publiques, /api/waitlist et /api/elio sans compte, et rien d'autre", async () => {
    const call = (path: string) => proxy(new NextRequest(`https://elio.test${path}`));
    expect((await call("/api/waitlist")).status).toBe(200);
    expect((await call("/api/elio")).status).toBe(200);
    for (const path of ["/confidentialite", "/aide"]) expect((await call(path)).status, path).toBe(200);
    expect((await call("/api/waitlist/export")).status).toBe(401);
    expect((await call("/api/people")).status).toBe(401);
    expect((await call("/compte")).headers.get("location")).toContain("/login");
  });
});

describe("robots, sitemap et métadonnées", () => {
  it("interdit /api, /compte et /login à tous les groupes", () => {
    const { rules, sitemap: map } = robots();
    for (const rule of [rules].flat()) expect(rule).toMatchObject({ allow: "/", disallow: ["/api", "/compte", "/login"] });
    expect(map).toBe("https://elio.test/sitemap.xml");
  });

  it("le sitemap ne liste que les pages prêtes, les autres sont en noindex", () => {
    expect(sitemap().map((p) => p.url)).toEqual(INDEXED_PAGES.map((path) => `https://elio.test${path}`));
    expect(pageMetadata("/", "Elio").robots).toBeUndefined();
    expect(pageMetadata("/prix", "x").robots).toMatchObject({ index: false });
    // Les pages légales attendent que lib/legal.ts soit rempli (voir aussi tests/legal.test.ts).
    for (const path of ["/confidentialite", "/aide", "/mentions-legales", "/cgv"] as const)
      expect(pageMetadata(path, "x").robots).toEqual(legalReady() ? undefined : { index: false, follow: true });
  });

  it("une seule adresse canonique, avec une image de partage", () => {
    const meta = pageMetadata("/prix", "Prix");
    expect(meta.alternates?.canonical).toBe("/prix");
    expect(JSON.stringify([meta.openGraph, meta.twitter]).match(/opengraph-image/g)).toHaveLength(2);
  });
});

describe("données structurées et llms.txt", () => {
  it("FAQPage reprend exactement la liste affichée, sans note ni avis", () => {
    const graph = homeJsonLd(faqItems())["@graph"] as Record<string, unknown>[];
    expect(graph.map((n) => n["@type"])).toEqual(["Organization", "WebSite", "SoftwareApplication", "FAQPage"]);
    const faq = graph[3].mainEntity as { name: string; acceptedAnswer: { text: string } }[];
    expect(faq.map((f) => [f.name, f.acceptedAnswer.text])).toEqual(faqItems().map((f) => [f.q, f.a]));
    expect(JSON.stringify(graph)).not.toMatch(/aggregateRating|"Review"/);
  });

  it("llms.txt dit que l'app n'est pas encore sur l'App Store et ne se vante pas", () => {
    const text = llmsTxt();
    expect(text).toContain("pas encore sur l'App Store");
    // Prix et essai ne sont pas décidés : rien de chiffré dans ce que lisent les moteurs et les IA.
    expect(text + JSON.stringify(homeJsonLd(faqItems()))).not.toMatch(/CHF|essai|"Offer"/);
    expect(text).not.toMatch(/meilleur|numéro 1|n° ?1|utilisateurs satisfaits/i);
  });

  it("n'annonce l'app que si le lien d'installation est posé", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_LINK", "https://apps.apple.com/ch/app/elio/id123456789");
    const all = llmsTxt() + JSON.stringify(homeJsonLd(faqItems()));
    expect(all).toContain("Elio est sur l'App Store");
    expect(all).toContain('"installUrl":"https://apps.apple.com/ch/app/elio/id123456789"');
    expect(all).not.toMatch(/en préparation|pas encore (sur|ouvert)/);
    vi.stubEnv("NEXT_PUBLIC_APP_LINK", "https://testflight.apple.com/join/AbCd1234");
    expect(llmsTxt()).toContain("bêta publique");
  });
});
