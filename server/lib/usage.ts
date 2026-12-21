// Coût de Claude par utilisateur : mesure, plafonds et résumé pour le tableau de bord admin.
// Elio est vendu ~8 CHF par mois : chaque appel est enregistré pour que le coût reste sous contrôle.

import { db, unwrap } from "./db";
import { localToMs, todayLocal } from "./time";

/** Prix en USD par million de jetons. */
export type Price = { input: number; output: number; cacheRead: number; cacheWrite: number };

/**
 * Grille de prix Anthropic (API directe), à mettre à jour quand les prix changent.
 * cacheWrite = 1,25 × l'entrée (cache de 5 minutes, le seul qu'on utilise).
 * cacheRead : 10 % de l'entrée, sauf Opus 5.5 et Sonnet 5.5 où c'est 5 %.
 * Haiku 5.5 coûte 5 × plus cher (0,50 / 2,50) au-delà de 100 000 jetons d'entrée : Elio n'envoie jamais autant, on l'ignore.
 * Les autres modèles sont là pour les replis côté serveur (response.model peut en nommer un)
 * et pour que le prix « modèle inconnu » (le plus cher de la grille) reste un vrai plafond.
 */
export const PRICES: Record<string, Price> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  "claude-sonnet-5": { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
  "claude-opus-5": { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  "claude-opus-4-8": { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  "claude-opus-4-7": { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  "claude-opus-4-6": { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
  "claude-sonnet-4-6": { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 },
  "claude-haiku-4-5": { input: 1, output: 5, cacheRead: 0.1, cacheWrite: 1.25 },
  "claude-fable-5-2": { input: 8, output: 40, cacheRead: 0.2, cacheWrite: 10 },
  "claude-fable-5-1": { input: 10, output: 50, cacheRead: 0.25, cacheWrite: 12.5 },
  "claude-fable-5": { input: 10, output: 50, cacheRead: 1, cacheWrite: 12.5 },
};

/** Modèle inconnu : on compte au prix le plus cher de la grille, pour ne jamais sous-estimer. */
const UNKNOWN_PRICE: Price = Object.values(PRICES).reduce((a, b) => (b.input > a.input ? b : a));

/** Prix d'un modèle : correspondance exacte, sinon le plus long préfixe connu (ex. versions datées). */
export function priceFor(model: string): Price {
  if (PRICES[model]) return PRICES[model];
  const key = Object.keys(PRICES)
    .filter((k) => model.startsWith(`${k}-`))
    .sort((a, b) => b.length - a.length)[0];
  return key ? PRICES[key] : UNKNOWN_PRICE;
}

/** Les champs de `response.usage` du SDK qui nous intéressent. */
export type TokenUsage = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
};

/** Coût d'un appel en USD. `input_tokens` n'inclut pas les jetons lus ou écrits dans le cache. */
export function costUsd(model: string, usage: TokenUsage): number {
  const p = priceFor(model);
  const total =
    usage.input_tokens * p.input +
    usage.output_tokens * p.output +
    (usage.cache_read_input_tokens ?? 0) * p.cacheRead +
    (usage.cache_creation_input_tokens ?? 0) * p.cacheWrite;
  return total / 1_000_000;
}

export type UsageKind = "interpret" | "answer" | "mail" | "note";

/** Enregistre un appel. Ne lève jamais : un souci de comptabilité ne doit pas casser la réponse. */
export async function recordUsage(userId: string, model: string, usage: TokenUsage, kind: UsageKind): Promise<void> {
  try {
    unwrap(
      await db()
        .from("usage")
        .insert({
          owner: userId,
          model,
          input_tokens: usage.input_tokens,
          output_tokens: usage.output_tokens,
          cache_read_tokens: usage.cache_read_input_tokens ?? 0,
          cache_write_tokens: usage.cache_creation_input_tokens ?? 0,
          cost_usd: costUsd(model, usage),
          kind,
        }),
    );
  } catch (err) {
    console.error("recordUsage", err);
  }
}

// ---------- Plafonds ----------

export type Limits = { dailyMessages: number; monthlyCostUsd: number };
export type UsageState = { messagesToday: number; monthCostUsd: number };
export type LimitCheck = { ok: true } | { ok: false; reason: "daily" | "monthly"; message: string };

function positive(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return value && Number.isFinite(n) && n > 0 ? n : fallback;
}

export function limitsFromEnv(env: Record<string, string | undefined> = process.env): Limits {
  return {
    dailyMessages: positive(env.DAILY_MESSAGE_LIMIT, 150),
    monthlyCostUsd: positive(env.MONTHLY_COST_LIMIT_USD, 3),
  };
}

/** Peut-on traiter un nouveau message ? `messagesToday` compte les messages déjà envoyés, sans le nouveau. */
export function checkLimits(state: UsageState, limits: Limits): LimitCheck {
  if (state.monthCostUsd >= limits.monthlyCostUsd) {
    return {
      ok: false,
      reason: "monthly",
      message:
        "Tu as beaucoup discuté avec moi ce mois-ci, j'ai atteint ma limite mensuelle. " +
        "Je serai de nouveau là le 1er du mois. Ton agenda et tes notes restent accessibles en attendant.",
    };
  }
  if (state.messagesToday >= limits.dailyMessages) {
    return {
      ok: false,
      reason: "daily",
      message:
        `On a déjà échangé ${limits.dailyMessages} messages aujourd'hui, c'est le maximum par jour. ` +
        "On reprend demain ? Ton agenda continue de tourner tout seul d'ici là.",
    };
  }
  return { ok: true };
}

/** Début du jour et du mois en heure locale, en ISO. */
export function periodStarts(now = Date.now()): { day: string; month: string } {
  const today = todayLocal(now);
  return {
    day: new Date(localToMs(today, "00:00")).toISOString(),
    month: new Date(localToMs(`${today.slice(0, 8)}01`, "00:00")).toISOString(),
  };
}

/** Lit en base les messages du jour et le coût du mois de l'utilisateur. */
export async function loadUsageState(userId: string, now = Date.now()): Promise<UsageState> {
  const { day, month } = periodStarts(now);
  const [messages, cost] = await Promise.all([
    db()
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("owner", userId)
      .eq("role", "user")
      .gte("created_at", day),
    db().rpc("usage_cost_since", { p_owner: userId, p_since: month }),
  ]);
  if (messages.error) throw new Error(messages.error.message);
  return { messagesToday: messages.count ?? 0, monthCostUsd: Number(unwrap<number | string>(cost)) };
}

// ---------- Tableau de bord admin ----------

/** L'e-mail fait-il partie de ADMIN_EMAILS (liste séparée par des virgules, casse ignorée) ? */
export function isAdmin(email: string | null | undefined, adminEmails: string | undefined): boolean {
  if (!email || !adminEmails) return false;
  const list = adminEmails.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return list.includes(email.trim().toLowerCase());
}

/** Une ligne de la fonction SQL usage_summary (bigint et numeric peuvent arriver en texte). */
export type SummaryRow = {
  owner: string;
  email: string | null;
  model: string;
  calls: number | string;
  messages: number | string;
  input_tokens: number | string;
  output_tokens: number | string;
  cache_read_tokens: number | string;
  cache_write_tokens: number | string;
  cost_usd: number | string;
};

export type UserSummary = { owner: string; email: string | null; costUsd: number; messages: number; avgCostPerMessageUsd: number };
export type ModelSummary = {
  model: string;
  costUsd: number;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
};
export type UsageSummary = {
  totalCostUsd: number;
  messages: number;
  calls: number;
  avgCostPerMessageUsd: number;
  byUser: UserSummary[];
  byModel: ModelSummary[];
};

const round = (n: number) => Math.round(n * 1e6) / 1e6;
const avg = (cost: number, messages: number) => (messages ? round(cost / messages) : 0);

/** Agrège les lignes (utilisateur × modèle) : totaux, par utilisateur, par modèle, du plus cher au moins cher. */
export function summarizeUsage(rows: SummaryRow[]): UsageSummary {
  const users = new Map<string, UserSummary>();
  const models = new Map<string, ModelSummary>();
  let total = 0;
  let messages = 0;
  let calls = 0;

  for (const r of rows) {
    const cost = Number(r.cost_usd);
    const msgs = Number(r.messages);
    total += cost;
    messages += msgs;
    calls += Number(r.calls);

    const u = users.get(r.owner) ?? { owner: r.owner, email: r.email, costUsd: 0, messages: 0, avgCostPerMessageUsd: 0 };
    u.costUsd += cost;
    u.messages += msgs;
    users.set(r.owner, u);

    const m = models.get(r.model) ?? {
      model: r.model,
      costUsd: 0,
      calls: 0,
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    };
    m.costUsd += cost;
    m.calls += Number(r.calls);
    m.inputTokens += Number(r.input_tokens);
    m.outputTokens += Number(r.output_tokens);
    m.cacheReadTokens += Number(r.cache_read_tokens);
    m.cacheWriteTokens += Number(r.cache_write_tokens);
    models.set(r.model, m);
  }

  return {
    totalCostUsd: round(total),
    messages,
    calls,
    avgCostPerMessageUsd: avg(total, messages),
    byUser: [...users.values()]
      .map((u) => ({ ...u, costUsd: round(u.costUsd), avgCostPerMessageUsd: avg(u.costUsd, u.messages) }))
      .sort((a, b) => b.costUsd - a.costUsd),
    byModel: [...models.values()].map((m) => ({ ...m, costUsd: round(m.costUsd) })).sort((a, b) => b.costUsd - a.costUsd),
  };
}

/** Résumé du mois en cours, tous utilisateurs confondus (réservé aux admins). */
export async function monthSummary(now = Date.now()): Promise<UsageSummary & { since: string }> {
  const { month } = periodStarts(now);
  const rows = unwrap<SummaryRow[]>(await db().rpc("usage_summary", { p_since: month }));
  return { since: month, ...summarizeUsage(rows) };
}
