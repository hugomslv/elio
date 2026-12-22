import { describe, expect, it } from "vitest";
import { checkEnv, configFlags, ENV_GROUPS, formatReport } from "@/lib/envCheck";

const SECRETS = {
  NEXT_PUBLIC_SUPABASE_URL: "https://abcd.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_PUBLICVALUE123",
  SUPABASE_SERVICE_ROLE_KEY: "sb_secret_TOPSECRETVALUE456",
  ANTHROPIC_API_KEY: "sk-ant-TOPSECRETANTHROPIC",
  NEXT_PUBLIC_SITE_URL: "https://elio.vercel.app",
  CRON_SECRET: "c".repeat(64),
};

const FULL = {
  ...SECRETS,
  GOOGLE_CLIENT_ID: "123-abc.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "GOCSPX-TOPSECRETGOOGLE",
  STRIPE_SECRET_KEY: "sk_test_TOPSECRETSTRIPE",
  STRIPE_WEBHOOK_SECRET: "whsec_TOPSECRETWEBHOOK",
  STRIPE_PRICE_MONTHLY: "price_month",
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: "BPUBLIC",
  VAPID_PRIVATE_KEY: "TOPSECRETVAPID",
  VAPID_SUBJECT: "mailto:joe@example.ch",
  TELEGRAM_BOT_TOKEN: "123456:TOPSECRETTELEGRAM",
  TELEGRAM_WEBHOOK_SECRET: "t".repeat(64),
  NEXT_PUBLIC_POSTHOG_KEY: "phc_PUBLICVALUE",
  CALENDAR_SECRET_KEY: "a1".repeat(32),
  MICROSOFT_CLIENT_ID: "11111111-2222-3333-4444-555555555555",
  MICROSOFT_CLIENT_SECRET: "Abc8Q~TOPSECRETMICROSOFT",
};

describe("checkEnv", () => {
  it("tout est vert avec toutes les variables, l'annuel et les options restant facultatifs", () => {
    const report = checkEnv(FULL);
    expect(report.ok).toBe(true);
    expect(Object.values(configFlags(report)).every(Boolean)).toBe(true);
  });

  it("ok dès que les groupes requis sont là ; Google, Stripe et VAPID coupent seulement une fonction", () => {
    const report = checkEnv(SECRETS);
    expect(report.ok).toBe(true);
    expect(configFlags(report)).toMatchObject({ supabase: true, claude: true, google: false, stripe: false, webPush: false });
  });

  it("Google exige la clé de chiffrement CALENDAR_SECRET_KEY (jeton chiffré, ELIO-40)", () => {
    const { CALENDAR_SECRET_KEY: _key, ...noKey } = FULL;
    expect(configFlags(checkEnv(noKey)).google).toBe(false);
    expect(configFlags(checkEnv(FULL)).google).toBe(true);
  });

  it("signale une variable requise absente ou vide", () => {
    const report = checkEnv({ ...SECRETS, ANTHROPIC_API_KEY: "   " });
    expect(report.ok).toBe(false);
    const claude = report.groups.find((g) => g.id === "claude");
    expect(claude?.vars[0]).toMatchObject({ name: "ANTHROPIC_API_KEY", state: "absent" });
  });

  it("refuse une clé secrète Supabase à la place de la clé publique", () => {
    const report = checkEnv({ ...SECRETS, NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_secret_oops" });
    expect(report.ok).toBe(false);
    expect(configFlags(report).supabase).toBe(false);
  });

  it("vérifie la forme : URL sans / final, exemple non remplacé, secret cron trop court, préfixes Stripe", () => {
    const bad = checkEnv({
      ...FULL,
      NEXT_PUBLIC_SUPABASE_URL: "https://abcd.supabase.co/",
      NEXT_PUBLIC_SITE_URL: "https://elio.example.ch",
      CRON_SECRET: "court",
      STRIPE_SECRET_KEY: "pk_live_publique",
      STRIPE_PRICE_YEARLY: "prod_123",
    });
    const invalid = bad.groups.flatMap((g) => g.vars).filter((v) => v.state === "invalide").map((v) => v.name);
    expect(invalid).toEqual([
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SITE_URL",
      "CRON_SECRET",
      "STRIPE_SECRET_KEY",
      "STRIPE_PRICE_YEARLY",
    ]);
  });

  it("autres agendas : facultatifs, clé de 32 octets, Secret ID Microsoft refusé à la place de la Value", () => {
    expect(checkEnv(SECRETS).ok).toBe(true);
    const calendars = (env: Record<string, string>) => checkEnv({ ...SECRETS, ...env }).groups.find((g) => g.id === "calendars")!;
    expect(calendars({}).level).toBe("facultatif");
    expect(calendars({}).ok).toBe(false);
    expect(calendars({ CALENDAR_SECRET_KEY: "a1".repeat(32) }).ok).toBe(true);
    expect(calendars({ CALENDAR_SECRET_KEY: "a1".repeat(32), ICLOUD_ENABLED: "oui" }).ok).toBe(false);
    expect(calendars({ CALENDAR_SECRET_KEY: "trop-courte" }).vars[0]).toMatchObject({ state: "invalide" });
    const bad = calendars({
      CALENDAR_SECRET_KEY: "a1".repeat(32),
      MICROSOFT_CLIENT_ID: "pas-un-guid",
      MICROSOFT_CLIENT_SECRET: "11111111-2222-3333-4444-555555555555",
    });
    expect(bad.vars.filter((v) => v.state === "invalide").map((v) => v.name)).toEqual(["MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET"]);
    expect(JSON.stringify(bad)).not.toContain("11111111");
  });

  it("couvre toutes les variables de .env.example", async () => {
    const { readFileSync } = await import("node:fs");
    const example = readFileSync(new URL("../.env.example", import.meta.url), "utf8");
    const names = [...example.matchAll(/^#?\s*([A-Z][A-Z0-9_]+)=/gm)].map((m) => m[1]);
    const known = new Set(ENV_GROUPS.flatMap((g) => g.vars.map((v) => v.name)));
    expect(names.filter((n) => !known.has(n))).toEqual([]);
  });
});

describe("formatReport", () => {
  it("n'affiche jamais une valeur, même invalide", () => {
    const env = { ...FULL, STRIPE_SECRET_KEY: "pk_live_TOPSECRETBAD", NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_secret_TOPSECRETLEAK" };
    const text = formatReport(checkEnv(env));
    expect(text).not.toMatch(/TOPSECRET|PUBLICVALUE|abcd\.supabase|elio\.vercel\.app/);
    expect(text).toContain("STRIPE_SECRET_KEY doit commencer par sk_test_");
  });

  it("dit en français ce qui manque et où le trouver", () => {
    const text = formatReport(checkEnv({}));
    expect(text).toContain("✗ Supabase");
    expect(text).toContain("ANTHROPIC_API_KEY manque. Où la trouver : platform.claude.com");
    expect(text).toContain("Il manque des variables indispensables");
  });
});
