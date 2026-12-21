import { describe, expect, it } from "vitest";
import {
  checkLimits,
  costUsd,
  isAdmin,
  limitsFromEnv,
  periodStarts,
  priceFor,
  PRICES,
  summarizeUsage,
  type SummaryRow,
} from "@/lib/usage";
import { localToMs } from "@/lib/time";

describe("costUsd", () => {
  it("compte entrée et sortie au prix de Haiku 5.5", () => {
    // 1 M en entrée (0,10) + 1 M en sortie (0,50)
    expect(costUsd("claude-haiku-5-5", { input_tokens: 1_000_000, output_tokens: 1_000_000 })).toBeCloseTo(0.6, 10);
  });

  it("compte les lectures et écritures de cache", () => {
    const cost = costUsd("claude-haiku-5-5", {
      input_tokens: 0,
      output_tokens: 0,
      cache_read_input_tokens: 1_000_000,
      cache_creation_input_tokens: 1_000_000,
    });
    expect(cost).toBeCloseTo(0.01 + 0.125, 10);
  });

  it("accepte des champs de cache null (forme du SDK)", () => {
    const usage = { input_tokens: 2000, output_tokens: 300, cache_read_input_tokens: null, cache_creation_input_tokens: null };
    expect(costUsd("claude-haiku-5-5", usage)).toBeCloseTo((2000 * 0.1 + 300 * 0.5) / 1e6, 12);
  });

  it("un message typique coûte une fraction de centime", () => {
    const cost = costUsd("claude-haiku-5-5", { input_tokens: 2500, output_tokens: 400 });
    expect(cost).toBeLessThan(0.001);
  });

  it("applique le prix d'Opus et de Sonnet", () => {
    const u = { input_tokens: 1_000_000, output_tokens: 1_000_000 };
    expect(costUsd("claude-opus-5-5", u)).toBeCloseTo(24, 10);
    expect(costUsd("claude-sonnet-5-5", u)).toBeCloseTo(12, 10);
  });
});

describe("priceFor", () => {
  it("distingue claude-opus-5-5 de claude-opus-5", () => {
    expect(priceFor("claude-opus-5-5")).toBe(PRICES["claude-opus-5-5"]);
    expect(priceFor("claude-opus-5")).toBe(PRICES["claude-opus-5"]);
  });

  it("reconnaît une version datée par son préfixe le plus long", () => {
    expect(priceFor("claude-opus-5-5-20270101")).toBe(PRICES["claude-opus-5-5"]);
    expect(priceFor("claude-opus-5-20270101")).toBe(PRICES["claude-opus-5"]);
  });

  it("compte un modèle inconnu au prix le plus cher", () => {
    const max = Math.max(...Object.values(PRICES).map((p) => p.input));
    expect(priceFor("modele-inconnu").input).toBe(max);
  });

  it("le prix inconnu n'est jamais sous le prix d'un modèle connu", () => {
    const unknown = priceFor("modele-inconnu");
    for (const p of Object.values(PRICES)) {
      expect(unknown.input).toBeGreaterThanOrEqual(p.input);
      expect(unknown.output).toBeGreaterThanOrEqual(p.output);
    }
  });
});

describe("checkLimits", () => {
  const limits = { dailyMessages: 150, monthlyCostUsd: 3 };

  it("laisse passer sous les plafonds", () => {
    expect(checkLimits({ messagesToday: 149, monthCostUsd: 2.99 }, limits)).toEqual({ ok: true });
  });

  it("bloque au 151e message du jour", () => {
    const r = checkLimits({ messagesToday: 150, monthCostUsd: 0 }, limits);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toBe("daily");
      expect(r.message).toContain("150");
    }
  });

  it("bloque quand le coût du mois atteint le plafond, en priorité", () => {
    const r = checkLimits({ messagesToday: 500, monthCostUsd: 3 }, limits);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("monthly");
  });
});

describe("limitsFromEnv", () => {
  it("valeurs par défaut", () => {
    expect(limitsFromEnv({})).toEqual({ dailyMessages: 150, monthlyCostUsd: 3 });
  });

  it("lit les variables et ignore les valeurs invalides", () => {
    expect(limitsFromEnv({ DAILY_MESSAGE_LIMIT: "50", MONTHLY_COST_LIMIT_USD: "1.5" })).toEqual({
      dailyMessages: 50,
      monthlyCostUsd: 1.5,
    });
    expect(limitsFromEnv({ DAILY_MESSAGE_LIMIT: "abc", MONTHLY_COST_LIMIT_USD: "-2" })).toEqual({
      dailyMessages: 150,
      monthlyCostUsd: 3,
    });
  });
});

describe("periodStarts", () => {
  it("donne minuit et le 1er du mois en heure de Zurich", () => {
    const now = localToMs("2026-12-21", "00:30");
    const { day, month } = periodStarts(now);
    expect(day).toBe("2026-12-20T23:00:00.000Z");
    expect(month).toBe("2026-11-30T23:00:00.000Z");
  });

  it("en heure d'été, le 1er du mois commence la veille à 22 h UTC", () => {
    // 1er août 00:30 à Zurich = 31 juillet 22:30 UTC : on est déjà en août.
    const { day, month } = periodStarts(Date.parse("2026-07-31T22:30:00Z"));
    expect(day).toBe("2026-07-31T22:00:00.000Z");
    expect(month).toBe("2026-07-31T22:00:00.000Z");
  });

  it("le jour du passage à l'heure d'hiver commence encore en heure d'été", () => {
    // 25 octobre 2026 : minuit est en CEST (UTC+2), le mois a commencé en CEST aussi.
    const { day, month } = periodStarts(Date.parse("2026-10-25T20:00:00Z"));
    expect(day).toBe("2026-10-24T22:00:00.000Z");
    expect(month).toBe("2026-09-30T22:00:00.000Z");
  });
});

describe("isAdmin", () => {
  it("compare sans tenir compte de la casse ni des espaces", () => {
    expect(isAdmin("Joe@Example.com", "admin@elio.ch, joe@example.com")).toBe(true);
  });

  it("refuse si la liste est vide ou l'e-mail absent", () => {
    expect(isAdmin("joe@example.com", undefined)).toBe(false);
    expect(isAdmin("joe@example.com", "")).toBe(false);
    expect(isAdmin(null, "joe@example.com")).toBe(false);
    expect(isAdmin("autre@example.com", "joe@example.com")).toBe(false);
  });
});

describe("summarizeUsage", () => {
  const row = (owner: string, model: string, cost: number | string, messages: number, calls = messages): SummaryRow => ({
    owner,
    email: `${owner}@example.com`,
    model,
    calls,
    messages,
    input_tokens: 1000 * calls,
    output_tokens: 100 * calls,
    cache_read_tokens: 0,
    cache_write_tokens: 0,
    cost_usd: cost,
  });

  it("résumé vide", () => {
    expect(summarizeUsage([])).toEqual({
      totalCostUsd: 0,
      messages: 0,
      calls: 0,
      avgCostPerMessageUsd: 0,
      byUser: [],
      byModel: [],
    });
  });

  it("agrège par utilisateur et par modèle, du plus cher au moins cher", () => {
    const s = summarizeUsage([
      row("ana", "claude-haiku-5-5", 0.2, 100, 110),
      row("ana", "claude-opus-5-5", "0.4", 0, 2),
      row("ben", "claude-haiku-5-5", 0.1, 50),
    ]);
    expect(s.totalCostUsd).toBeCloseTo(0.7, 10);
    expect(s.messages).toBe(150);
    expect(s.calls).toBe(162);
    expect(s.avgCostPerMessageUsd).toBeCloseTo(0.7 / 150, 6);

    expect(s.byUser.map((u) => u.owner)).toEqual(["ana", "ben"]);
    expect(s.byUser[0]).toMatchObject({ email: "ana@example.com", messages: 100 });
    expect(s.byUser[0].costUsd).toBeCloseTo(0.6, 10);
    expect(s.byUser[0].avgCostPerMessageUsd).toBeCloseTo(0.006, 10);
    expect(s.byUser[1].avgCostPerMessageUsd).toBeCloseTo(0.002, 10);

    expect(s.byModel.map((m) => m.model)).toEqual(["claude-opus-5-5", "claude-haiku-5-5"]);
    expect(s.byModel[1]).toMatchObject({ calls: 160, inputTokens: 160_000, outputTokens: 16_000 });
    expect(s.byModel[1].costUsd).toBeCloseTo(0.3, 10);
  });
});
