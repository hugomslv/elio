import { describe, expect, it } from "vitest";
import { gazeToward, pickPerch, placeBubble, readingTime, stepSpring, stretch, type Spot } from "@/lib/companion";
import { pageAccess, parseAppLink } from "@/lib/app-link";
import { chatEntries, sectionLines, SIGNED_UP } from "@/lib/elio-lines";
import { faq } from "@/lib/site";
import { french } from "@/lib/typography";

const at = (y: number, size = 84): Spot => ({ x: 100, y, size });

describe("pickPerch", () => {
  it("prend le perchoir le mieux placé, et reste dans son coin s'il n'y en a pas à l'écran", () => {
    expect(pickPerch([at(-300), at(380), at(700)], -1, 800)).toBe(1);
    expect(pickPerch([at(-300), at(1200)], -1, 800)).toBe(-1);
    expect(pickPerch([], -1, 800)).toBe(-1);
  });

  it("ignore un perchoir masqué par le CSS", () => {
    expect(pickPerch([at(0, 0), at(300, 0)], -1, 800)).toBe(-1);
  });

  it("n'hésite pas au bord : il part plus tard qu'il n'arrive", () => {
    expect(pickPerch([at(80)], -1, 800)).toBe(-1);
    expect(pickPerch([at(80)], 0, 800)).toBe(0);
    expect(pickPerch([at(40)], 0, 800)).toBe(-1);
  });

  it("ne quitte pas sa place pour une autre à peine meilleure, mais la quitte pour une nettement meilleure", () => {
    expect(pickPerch([at(270), at(380)], 0, 800)).toBe(0);
    expect(pickPerch([at(80), at(380)], 0, 800)).toBe(1);
  });
});

describe("mouvement", () => {
  it("le ressort arrive à destination et s'arrête, même avec des images lentes", () => {
    for (const dt of [1 / 120, 1 / 60, 1 / 8, 5]) {
      let s = { value: 0, velocity: 0 };
      for (let i = 0; i < 400; i++) s = stepSpring(s, 500, 130, 19, dt);
      expect(s.value).toBeCloseTo(500, 1);
      expect(s.velocity).toBeCloseTo(0, 1);
    }
  });

  it("l'étirement garde le volume et reste borné", () => {
    expect(stretch(0, 0)).toMatchObject({ along: 1, across: 1 });
    const fast = stretch(90_000, 0);
    expect(fast.along).toBeLessThanOrEqual(1.22);
    expect(fast.along * fast.across).toBeCloseTo(1);
  });

  it("le regard reste dans le disque unité", () => {
    const g = gazeToward({ x: 0, y: 0 }, { x: 9000, y: -9000 });
    expect(Math.hypot(g.x, g.y)).toBeCloseTo(1);
    expect(gazeToward({ x: 5, y: 5 }, { x: 5, y: 5 })).toEqual({ x: 0, y: 0 });
  });
});

describe("placeBubble", () => {
  const phone = { width: 390, height: 700 };
  const bubble = { width: 200, height: 66 };

  it("choisit le côté libre", () => {
    expect(placeBubble({ x: 80, y: 120, size: 84 }, bubble, phone).side).toBe("droite");
    expect(placeBubble({ x: 340, y: 640, size: 62 }, bubble, phone).side).toBe("gauche");
    expect(placeBubble({ x: 195, y: 300, size: 120 }, bubble, phone).side).toBe("dessus");
    expect(placeBubble({ x: 195, y: 90, size: 120 }, bubble, phone).side).toBe("dessous");
  });

  it("reste au-dessus du bas donné (bandeau de consentement)", () => {
    for (const y of [300, 450, 499]) {
      const { top, side } = placeBubble({ x: 340, y, size: 62 }, bubble, { width: 390, height: 500 });
      expect(side).toBe("gauche");
      expect(top + bubble.height).toBeLessThanOrEqual(488);
    }
  });

  it("ne sort jamais de l'écran sur les côtés", () => {
    for (let x = 0; x <= 390; x += 13) {
      const { left } = placeBubble({ x, y: 300, size: 84 }, bubble, phone);
      expect(left).toBeGreaterThanOrEqual(12);
      expect(left + bubble.width).toBeLessThanOrEqual(378);
    }
  });
});

describe("ce que dit Elio", () => {
  const all = (["a", "b"] as const).flatMap((v) => (["app", "liste", "bientot"] as const).map((w) => sectionLines(v, w)));

  it("a quelque chose à dire dans chaque section, en phrases courtes", () => {
    for (const lines of all) {
      for (const id of ["hero", "comment", "etudiants", "benefices", "faq", "liste_attente", "cta_final"] as const) {
        expect(lines[id]?.length, id).toBeGreaterThan(0);
        for (const l of lines[id]!) expect(l.text.length, l.text).toBeLessThanOrEqual(55);
      }
    }
  });

  it("ne demande pas d'e-mail quand la liste est fermée", () => {
    expect(JSON.stringify([sectionLines("a", "bientot"), sectionLines("b", "app"), chatEntries("app"), chatEntries("bientot")])).not.toMatch(/e-mail|liste d'attente/);
  });

  it("répond à toutes les questions de la FAQ, sans prix ni vantardise", () => {
    expect(chatEntries("liste").map((c) => c.id).sort()).toEqual(faq().map((f) => f.id).sort());
    expect(JSON.stringify([all, chatEntries("app"), chatEntries("liste"), SIGNED_UP])).not.toMatch(/CHF|essai|meilleur|App Store|télécharge/i);
  });

  it("laisse le temps de lire", () => {
    expect(readingTime("Je pose rien sur tes cours.")).toBeGreaterThan(3000);
  });
});

describe("lien d'installation", () => {
  it("reconnaît l'App Store et TestFlight, et refuse tout le reste", () => {
    expect(parseAppLink(" https://apps.apple.com/ch/app/elio/id123456789 ")).toMatchObject({ kind: "store", id: "123456789" });
    expect(parseAppLink("https://testflight.apple.com/join/AbCd1234")).toMatchObject({ kind: "beta", id: null });
    for (const bad of [undefined, "", "à venir", "http://apps.apple.com/app/id1", "https://apps.apple.com/ch/app/elio", "https://apps.apple.com.evil.test/app/id1", "javascript:alert(1)"]) {
      expect(parseAppLink(bad), String(bad)).toBeNull();
    }
  });

  it("l'app passe avant la liste d'attente", () => {
    expect(pageAccess(parseAppLink("https://testflight.apple.com/join/AbCd1234"), true)).toBe("app");
    expect(pageAccess(null, true)).toBe("liste");
    expect(pageAccess(null, false)).toBe("bientot");
  });
});

it("french() colle la ponctuation double au mot", () => {
  expect(french("Tu viens ? « Oui » : non !")).toBe("Tu viens\u00a0? «\u00a0Oui\u00a0»\u00a0: non\u00a0!");
});
