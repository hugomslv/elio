import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanUrl,
  CONSENT_MAX_AGE_MS,
  isSectionVisible,
  isTrackedPath,
  newScrollMarks,
  parseChoice,
  prepareEvent,
  safeLocation,
  readAttribution,
  SectionTimer,
  serializeChoice,
  type EventState,
} from "@/lib/analytics-core";
import { EXPERIMENT_KEY, type ScrollMark } from "@/lib/analytics-events";
import { chooseLanding, dailyVariant, isBot, type LandingInput } from "@/lib/variant-core";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1";
const NOON = Date.parse("2026-12-21T12:00:00Z");
const DAY = 86_400_000;

describe("choix de la version", () => {
  const base: LandingInput = { forced: undefined, cookie: undefined, ip: "203.0.113.7", userAgent: IPHONE, enabled: true, salt: "s".repeat(32), now: NOON };

  it("éteint par défaut, ou sans sel ou sans IP : A, hors expérience", () => {
    for (const off of [{ enabled: false }, { salt: undefined }, { ip: null }]) {
      expect(chooseLanding({ ...base, ...off })).toEqual({ variant: "a", experiment: false, preview: false });
    }
  });

  it("?v= force la version, même éteint, et sort des statistiques", () => {
    expect(chooseLanding({ ...base, enabled: false, forced: "b" })).toEqual({ variant: "b", experiment: false, preview: true });
    expect(chooseLanding({ ...base, forced: ["a", "b"] })).toEqual({ variant: "a", experiment: false, preview: true });
    expect(chooseLanding({ ...base, forced: "c" }).preview).toBe(false);
  });

  it("stable dans la journée, retiré au sort le lendemain, moitié-moitié", () => {
    let b = 0;
    let changed = 0;
    for (let i = 0; i < 4000; i++) {
      const ip = `10.0.${i >> 8}.${i & 255}`;
      const v = dailyVariant(ip, IPHONE, "sel", NOON);
      expect(dailyVariant(ip, IPHONE, "sel", NOON + 3_600_000)).toBe(v);
      if (v === "b") b++;
      if (dailyVariant(ip, IPHONE, "sel", NOON + DAY) !== v) changed++;
    }
    expect(b).toBeGreaterThan(1850);
    expect(b).toBeLessThan(2150);
    expect(changed).toBeGreaterThan(1850);
  });

  it("le cookie posé après consentement l'emporte, une valeur inconnue est ignorée", () => {
    expect(chooseLanding({ ...base, cookie: "a" }).variant).toBe("a");
    expect(chooseLanding({ ...base, cookie: "b" })).toEqual({ variant: "b", experiment: true, preview: false });
    expect(chooseLanding({ ...base, cookie: "z" }).variant).toBe(chooseLanding(base).variant);
  });

  it("les robots voient toujours A, même avec ?v=b", () => {
    const bots = [
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "Mozilla/5.0 (compatible; bingbot/2.0)",
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; OAI-SearchBot/1.0)",
      "Mozilla/5.0 (compatible; Claude-User/1.0; +Claude-User@anthropic.com)",
      "Mozilla/5.0 (compatible; Bytespider; spider-feedback@bytedance.com)",
      "facebookexternalhit/1.1",
      "",
    ];
    for (const userAgent of bots) {
      expect(chooseLanding({ ...base, userAgent, forced: "b", cookie: "b" })).toEqual({ variant: "a", experiment: false, preview: false });
    }
    expect(isBot(IPHONE)).toBe(false);
    expect(isBot("Mozilla/5.0 (Linux; Android 13; CUBOT P80) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36")).toBe(false);
    expect(isBot(`${IPHONE} musical_ly_39 BytedanceWebview`)).toBe(false);
  });
});

describe("consentement", () => {
  it("relit le choix, le redemande après six mois et ignore l'illisible", () => {
    expect(parseChoice(serializeChoice("accepte", NOON), NOON + DAY)).toBe("accepte");
    expect(parseChoice(serializeChoice("refuse", NOON), NOON)).toBe("refuse");
    expect(parseChoice(serializeChoice("accepte", NOON), NOON + CONSENT_MAX_AGE_MS)).toBeNull();
    for (const raw of [null, "", "oui", "null", '{"choix":"peut-être","date":1}', '{"choix":"accepte"}']) expect(parseChoice(raw, NOON)).toBeNull();
  });
});

describe("provenance", () => {
  const site = "https://elio.example";
  it("UTM d'abord, puis TikTok, puis le référent, puis direct", () => {
    expect(readAttribution(`${site}/?utm_source=TikTok&utm_campaign=lancement`, "", IPHONE)).toEqual({ source: "tiktok", utm_source: "TikTok", utm_campaign: "lancement" });
    expect(readAttribution(`${site}/?ttclid=SECRET`, "", IPHONE)).toEqual({ source: "tiktok" });
    expect(readAttribution(site, "https://www.tiktok.com/", IPHONE).source).toBe("tiktok");
    expect(readAttribution(site, "", `${IPHONE} BytedanceWebview`).source).toBe("tiktok");
    expect(readAttribution(site, "https://nottiktok.com/", IPHONE).source).toBe("nottiktok.com");
    expect(readAttribution(site, `${site}/prix`, IPHONE).source).toBe("direct");
  });
  it("n'accepte pas une adresse e-mail en UTM", () => {
    expect(readAttribution(`${site}/?utm_content=lea@exemple.ch`, "", IPHONE)).toEqual({ source: "direct" });
  });
});

describe("prepareEvent", () => {
  const state: EventState = {
    pathname: "/",
    choice: null,
    landing: { variant: "b", experiment: true, preview: false },
    attribution: { source: "tiktok" },
  };
  const event = (name: string, properties: Record<string, unknown> = {}) => ({ event: name, properties });

  it("ajoute la variante sous le nom attendu par PostHog, la source et le consentement", () => {
    expect(prepareEvent(event("clic_bouton", { emplacement: "hero" }), state)?.properties).toEqual({
      emplacement: "hero",
      variante: "b",
      [`$feature/${EXPERIMENT_KEY}`]: "b",
      source: "tiktok",
      consentement: "sans_reponse",
    });
  });

  it("hors expérience, aucune propriété d'expérience ; en aperçu ou hors du site public, rien ne part", () => {
    const off = prepareEvent(event("x"), { ...state, landing: { variant: "a", experiment: false, preview: false } });
    expect(off?.properties).not.toHaveProperty(`$feature/${EXPERIMENT_KEY}`);
    expect(prepareEvent(event("x"), { ...state, landing: { variant: "b", experiment: false, preview: true } })).toBeNull();
    for (const pathname of ["/compte", "/login", "/merci", "/api/x"]) expect(prepareEvent(event("x"), { ...state, pathname })).toBeNull();
    expect(isTrackedPath("/prix")).toBe(true);
    // Ouvertes depuis l'app : les mesurer reviendrait à collecter des données dans l'app.
    for (const path of ["/confidentialite", "/aide"]) expect(isTrackedPath(path), path).toBe(false);
  });

  it("clics automatiques, cartes de chaleur et enregistrements seulement après accord", () => {
    for (const name of ["$autocapture", "$$heatmap", "$snapshot"]) {
      expect(prepareEvent(event(name), state)).toBeNull();
      expect(prepareEvent(event(name), { ...state, choice: "refuse" })).toBeNull();
      expect(prepareEvent(event(name), { ...state, choice: "accepte" })).not.toBeNull();
    }
    expect(prepareEvent(event("$web_vitals"), state)).not.toBeNull();
  });

  it("un refus coupe tout, même le comptage sans cookie", () => {
    for (const name of ["$pageview", "section_vue", "exposition_landing", "$web_vitals"]) {
      expect(prepareEvent(event(name), { ...state, choice: "refuse" })).toBeNull();
    }
  });

  it("nettoie la barre d'adresse avant un enregistrement, sans perdre UTM, aperçu ni ancre", () => {
    expect(safeLocation("https://elio.example/?email=lea@exemple.ch&nom=Durand&ttclid=CLIC&utm_source=tiktok#faq")).toBe("/?utm_source=tiktok#faq");
    expect(safeLocation("https://elio.example/?v=b&x=1")).toBe("/?v=b");
    expect(safeLocation("https://elio.example/#lea@exemple.ch")).toBe("/");
  });

  it("enlève e-mails, paramètres inconnus et identifiants publicitaires, partout", () => {
    const dirty = {
      $current_url: "https://elio.example/?email=lea@exemple.ch&utm_source=tiktok&ttclid=CLIC#lea@exemple.ch",
      ttclid: "CLIC",
      $initial_ttclid: "CLIC",
      $heatmap_data: { "https://elio.example/?token=SECRET": [{ x: 1, y: 2 }] },
      $elements_chain: 'a:text="écris à lea@exemple.ch"',
    };
    const out = prepareEvent({ ...event("$pageview", dirty), $set_once: { $initial_current_url: dirty.$current_url } }, state)!;
    expect(JSON.stringify(out)).not.toMatch(/lea|CLIC|SECRET|token/);
    expect(out.properties.$current_url).toBe("https://elio.example/?utm_source=tiktok");
    expect(out.properties.$heatmap_data).toEqual({ "https://elio.example/": [{ x: 1, y: 2 }] });
    expect(cleanUrl("pas une adresse")).toBe("pas une adresse");
  });
});

describe("défilement et temps par section", () => {
  it("envoie chaque palier une seule fois", () => {
    const sent = new Set<ScrollMark>();
    expect(newScrollMarks(0, 500, 4000, sent)).toEqual([]);
    expect(newScrollMarks(1600, 500, 4000, sent)).toEqual([25, 50]);
    expect(newScrollMarks(1700, 500, 4000, sent)).toEqual([]);
    expect(newScrollMarks(3499.5, 500, 4000, sent)).toEqual([75, 100]);
  });

  it("une section haute compte dès qu'elle remplit la moitié de l'écran", () => {
    expect(isSectionVisible(150, 300, 800)).toBe(true);
    expect(isSectionVisible(100, 300, 800)).toBe(false);
    expect(isSectionVisible(400, 3000, 800)).toBe(true);
    expect(isSectionVisible(0, 0, 800)).toBe(false);
  });

  it("additionne le temps, sans compter l'onglet caché ni compter deux fois", () => {
    const t = new SectionTimer();
    expect(t.update("hero", true, 0)).toBe(true);
    expect(t.update("hero", true, 1000)).toBe(false);
    t.update("hero", false, 2000);
    t.update("faq", true, 2000);
    expect(t.flush(5000, true)).toEqual([{ section: "hero", secondes: 2 }, { section: "faq", secondes: 3 }]);
    expect(t.flush(60_000, true)).toEqual([]); // onglet caché entre-temps
    expect(t.update("faq", true, 60_000)).toBe(false); // déjà vue
    expect(t.flush(61_000, false)).toEqual([{ section: "faq", secondes: 1 }]);
    expect(t.flush(63_000, true)).toEqual([{ section: "faq", secondes: 2 }]);
  });
});

describe("sans clé PostHog", () => {
  afterEach(() => vi.resetModules());
  it("la mesure est éteinte et track() ne fait rien", async () => {
    const { analyticsConfigured, track } = await import("@/lib/analytics");
    expect(analyticsConfigured).toBe(false);
    expect(() => track("section_vue", { section: "hero" })).not.toThrow();
  });
});
