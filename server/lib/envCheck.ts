// Liste des variables d'environnement du serveur et vérification de leur présence et de leur forme.
// Pur : ne lit que l'objet qu'on lui donne. Aucun message ne contient jamais une valeur.

import { demoCodeProblem, demoEmailProblem } from "./demoAccess-core.ts";

export type EnvSource = Record<string, string | undefined>;

/** requis : Elio ne démarre pas sans. fonction : une fonction précise est coupée. facultatif : valeur par défaut. */
export type Level = "requis" | "fonction" | "facultatif";

export type EnvGroup = {
  id: "supabase" | "claude" | "site" | "cron" | "google" | "stripe" | "webPush" | "telegram" | "calendars" | "landing" | "options";
  label: string;
  level: Level;
  /** Ce qui ne marche pas si le groupe manque (affiché pour « fonction »). */
  impact: string;
  vars: EnvVar[];
};

export type EnvVar = {
  name: string;
  /** Où trouver la valeur, en une ligne. */
  where: string;
  /** Facultative même dans un groupe requis. */
  optional?: boolean;
  /** Renvoie un problème de forme, ou null. Ne doit jamais citer la valeur. */
  check?: (value: string) => string | null;
};

const httpsUrl = (value: string) => {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.hostname !== "localhost" && !url.hostname.startsWith("192.168.")) {
      return "doit commencer par https://";
    }
    return value.endsWith("/") ? "enlève le / final" : null;
  } catch {
    return "n'est pas une adresse valide (ex. https://...)";
  }
};

const prefix = (...prefixes: string[]) => (value: string) =>
  prefixes.some((p) => value.startsWith(p)) ? null : `doit commencer par ${prefixes.join(" ou ")}`;

const guid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? null : "doit être un identifiant de la forme 1234abcd-...";

const positiveNumber = (value: string) => (Number(value) > 0 ? null : "doit être un nombre positif");

const count = (value: string) => (/^\d+$/.test(value) ? null : "doit être un nombre entier (0 = éteint)");
const onOff = (value: string) => (value === "1" || value === "0" ? null : "doit être 1 (allumé) ou 0 (éteint)");

/** Clé de chiffrement en base : jeton Google (ELIO-40), mots de passe iCloud, jetons Outlook. */
const SECRET_KEY: EnvVar = {
  name: "CALENDAR_SECRET_KEY",
  where: "à générer : openssl rand -hex 32 (chiffre le jeton Google, les mots de passe iCloud et les jetons Outlook ; ne plus la changer ensuite)",
  // Même règle que parseKey (calendars/secret.ts), recopiée : ce fichier se lance seul avec node (npm run check-env).
  check: (v) =>
    /^[0-9a-f]{64}$/i.test(v) || Buffer.from(v, "base64").length === 32
      ? null
      : "doit faire 32 octets : 64 caractères hexadécimaux (openssl rand -hex 32)",
};

export const ENV_GROUPS: EnvGroup[] = [
  {
    id: "supabase",
    label: "Supabase (base de données et connexion)",
    level: "requis",
    impact: "rien ne marche",
    vars: [
      { name: "NEXT_PUBLIC_SUPABASE_URL", where: "Supabase > bouton Connect > Project URL", check: httpsUrl },
      {
        name: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
        where: "Supabase > Settings > API Keys > Publishable key (ou l'ancienne clé anon)",
        // Cette clé part dans le navigateur et l'app : une clé secrète ici serait publique.
        check: (v) => (v.startsWith("sb_secret_") ? "est une clé secrète : mets ici la Publishable key" : null),
      },
      {
        name: "SUPABASE_SERVICE_ROLE_KEY",
        where: "Supabase > Settings > API Keys > Secret key (ou l'ancienne clé service_role)",
        check: (v) => (v.startsWith("sb_publishable_") ? "est la clé publique : mets ici la Secret key" : null),
      },
    ],
  },
  {
    id: "claude",
    label: "Claude (comprendre les messages)",
    level: "requis",
    impact: "Elio ne comprend plus les messages",
    vars: [{ name: "ANTHROPIC_API_KEY", where: "platform.claude.com > API Keys", check: prefix("sk-ant-") }],
  },
  {
    id: "site",
    label: "Adresse publique du site",
    level: "requis",
    impact: "liens de paiement et de retour cassés",
    vars: [
      {
        name: "NEXT_PUBLIC_SITE_URL",
        where: "l'adresse Vercel du projet, ex. https://elio.vercel.app",
        check: (v) => (v.includes("example.") ? "c'est encore l'exemple de .env.example" : httpsUrl(v)),
      },
    ],
  },
  {
    id: "cron",
    label: "Secret des routines (tick toutes les 15 min)",
    level: "requis",
    impact: "pas de to-do du matin ni de bilan du soir",
    vars: [
      {
        name: "CRON_SECRET",
        where: "à générer : openssl rand -hex 32 (même valeur dans les secrets GitHub)",
        check: (v) => (v.length >= 32 ? null : "trop court : au moins 32 caractères"),
      },
    ],
  },
  {
    id: "google",
    label: "Google Agenda",
    level: "fonction",
    impact: "impossible de relier Google Agenda",
    vars: [
      {
        name: "GOOGLE_CLIENT_ID",
        where: "Google Cloud > Google Auth Platform > Clients",
        check: (v) => (v.endsWith(".apps.googleusercontent.com") ? null : "doit finir par .apps.googleusercontent.com"),
      },
      { name: "GOOGLE_CLIENT_SECRET", where: "Google Cloud > Google Auth Platform > Clients > ton client", check: prefix("GOCSPX-") },
      {
        name: "GMAIL_ENABLED",
        where: "1 pour ouvrir Gmail (courrier, colis, réponses), vide tant que Google n'a pas validé l'accès aux mails",
        optional: true,
        check: onOff,
      },
      // Le jeton Google est chiffré en base (exigence de Google) : sans clé, on refuse de relier Google.
      SECRET_KEY,
    ],
  },
  {
    id: "stripe",
    label: "Stripe (abonnements)",
    level: "fonction",
    impact: "pas d'abonnement (inutile tant que BILLING_ENABLED n'est pas à 1 : Elio est gratuit)",
    vars: [
      {
        name: "BILLING_ENABLED",
        where: "1 pour mettre l'abonnement en service, vide tant qu'Elio est gratuit",
        optional: true,
        check: (v) => (v === "1" ? null : "doit valoir 1, ou rester vide"),
      },
      { name: "STRIPE_SECRET_KEY", where: "Stripe > Développeurs > Clés API > Clé secrète", check: prefix("sk_test_", "sk_live_", "rk_test_", "rk_live_") },
      { name: "STRIPE_WEBHOOK_SECRET", where: "Stripe > Développeurs > Webhooks > ta destination > Clé de signature", check: prefix("whsec_") },
      { name: "STRIPE_PRICE_MONTHLY", where: "Stripe > Catalogue de produits > Elio > prix mensuel", check: prefix("price_") },
      { name: "STRIPE_PRICE_YEARLY", where: "Stripe > Catalogue de produits > Elio > prix annuel", optional: true, check: prefix("price_") },
    ],
  },
  {
    id: "webPush",
    label: "Notifications du site web (VAPID)",
    level: "fonction",
    impact: "pas de notifications dans le navigateur (l'app iPhone n'en a pas besoin)",
    vars: [
      { name: "NEXT_PUBLIC_VAPID_PUBLIC_KEY", where: "npx web-push generate-vapid-keys > Public Key" },
      { name: "VAPID_PRIVATE_KEY", where: "npx web-push generate-vapid-keys > Private Key" },
      { name: "VAPID_SUBJECT", where: "mailto:ton@adresse.ch", check: prefix("mailto:", "https://") },
    ],
  },
  {
    id: "telegram",
    label: "Bot Telegram",
    level: "fonction",
    impact: "pas de discussion avec Elio sur Telegram",
    vars: [
      { name: "TELEGRAM_BOT_TOKEN", where: "Telegram > @BotFather > /newbot > le jeton donné" },
      { name: "TELEGRAM_WEBHOOK_SECRET", where: "une longue chaîne au hasard (openssl rand -hex 32), la même dans la commande setWebhook" },
    ],
  },
  {
    id: "landing",
    label: "Page d'accueil (mesure d'audience, liste d'attente, test A/B)",
    level: "fonction",
    impact: "pas de statistiques sur le site public",
    vars: [
      { name: "NEXT_PUBLIC_POSTHOG_KEY", where: "PostHog (région UE) > Settings > Project > Project API key", check: prefix("phc_") },
      { name: "NEXT_PUBLIC_WAITLIST", where: "1 pour afficher la liste d'attente (migration 015 requise)", optional: true, check: onOff },
      {
        name: "NEXT_PUBLIC_APP_LINK",
        where: "lien App Store ou invitation TestFlight, seulement quand l'app est disponible",
        optional: true,
        check: (v) => (/^https:\/\/(apps\.apple\.com\/.+\/id\d+|testflight\.apple\.com\/join\/\w+)/.test(v) ? null : "doit être un lien apps.apple.com/.../id123 ou testflight.apple.com/join/..."),
      },
      { name: "SITE_CHAT_DAILY_LIMIT", where: "réponses de l'IA par jour dans le chat du site, ex. 100 (migration 017 requise)", optional: true, check: count },
      {
        name: "PRICE_TEST",
        where: "prix à tester sur /offre, ex. 5 ou 5,10 (migration 020 requise, voir docs/test-de-prix.md)",
        optional: true,
        // Mêmes montants que PRICES_ALLOWED (lib/price-test.ts) : ce fichier tourne aussi sans Next, donc sans import.
        check: (v) => (/^\s*(3|5|8|10)\s*(,\s*(3|5|8|10)\s*)*$/.test(v) ? null : "montants acceptés : 3, 5, 8 et 10, séparés par des virgules"),
      },
      { name: "LANDING_EXPERIMENT", where: "1 pour lancer le test A/B", optional: true, check: onOff },
      {
        name: "LANDING_AB_SALT",
        where: "à générer : openssl rand -hex 32 (sans elle, le test A/B reste éteint)",
        optional: true,
        check: (v) => (v.length >= 32 ? null : "trop court : au moins 32 caractères"),
      },
    ],
  },
  {
    id: "calendars",
    label: "Autres agendas (iCloud, Outlook)",
    level: "facultatif",
    impact: "seul Google Agenda peut être relié",
    vars: [
      SECRET_KEY,
      {
        name: "ICLOUD_ENABLED",
        where: "1 pour laisser relier iCloud par mot de passe pour app ; vide pour la version de l'App Store",
        optional: true,
        check: onOff,
      },
      { name: "MICROSOFT_CLIENT_ID", where: "portal.azure.com > App registrations > Elio > Application (client) ID", optional: true, check: guid },
      {
        name: "MICROSOFT_CLIENT_SECRET",
        where: "portal.azure.com > App registrations > Elio > Certificates & secrets > Value (pas le Secret ID)",
        optional: true,
        check: (v) => (guid(v) === null ? "c'est le Secret ID : copie plutôt la colonne Value" : null),
      },
    ],
  },
  {
    id: "options",
    label: "Réglages facultatifs",
    level: "facultatif",
    impact: "valeurs par défaut",
    vars: [
      { name: "ADMIN_EMAILS", where: "ton e-mail, pour voir le coût de Claude sur /api/admin/usage", optional: true },
      { name: "CLAUDE_MODEL", where: "défaut claude-haiku-5-5", optional: true, check: prefix("claude-") },
      { name: "DAILY_MESSAGE_LIMIT", where: "défaut 150 messages par jour et par personne", optional: true, check: positiveNumber },
      { name: "MONTHLY_COST_LIMIT_USD", where: "défaut 3 USD par mois et par personne", optional: true, check: positiveNumber },
      { name: "EXPO_ACCESS_TOKEN", where: "seulement si « Enhanced security for push notifications » est activé sur expo.dev", optional: true },
      { name: "APP_TIMEZONE", where: "défaut Europe/Zurich", optional: true },
      // Ici et pas dans un groupe à part : /api/health, public, ne doit pas dire que cet accès existe.
      {
        name: "DEMO_ACCOUNT_EMAIL",
        where: "adresse du compte donné à l'examinateur d'Apple (docs/mise-en-route.md, étape 13) ; vide = accès fermé",
        optional: true,
        check: demoEmailProblem,
      },
      {
        name: "DEMO_ACCOUNT_CODE",
        where: "code fixe de ce compte, 8 chiffres au hasard (docs/mise-en-route.md, étape 13) ; vide = accès fermé",
        optional: true,
        check: demoCodeProblem,
      },
    ],
  },
];

export type VarStatus = { name: string; where: string; optional: boolean; state: "ok" | "absent" | "invalide"; problem?: string };
export type GroupStatus = { id: EnvGroup["id"]; label: string; level: Level; impact: string; ok: boolean; vars: VarStatus[] };
export type EnvReport = { ok: boolean; groups: GroupStatus[] };

/** Vérifie toutes les variables. `ok` global : tous les groupes « requis » sont complets et bien formés. */
export function checkEnv(env: EnvSource): EnvReport {
  const groups = ENV_GROUPS.map((g): GroupStatus => {
    const vars = g.vars.map((v): VarStatus => {
      const value = env[v.name]?.trim();
      const base = { name: v.name, where: v.where, optional: !!v.optional };
      if (!value) return { ...base, state: "absent" };
      const problem = v.check?.(value) ?? null;
      return problem ? { ...base, state: "invalide", problem } : { ...base, state: "ok" };
    });
    const ok = vars.every((v) => v.state === "ok" || (v.optional && v.state === "absent"));
    return { id: g.id, label: g.label, level: g.level, impact: g.impact, ok, vars };
  });
  return { ok: groups.every((g) => g.level !== "requis" || g.ok), groups };
}

/** Un booléen par groupe, sans aucune valeur : ce que /api/health peut montrer à tout le monde. */
export function configFlags(report: EnvReport): Record<EnvGroup["id"], boolean> {
  return Object.fromEntries(report.groups.map((g) => [g.id, g.ok])) as Record<EnvGroup["id"], boolean>;
}

/** Rapport lisible en français. Ne contient que des noms de variables, jamais de valeur. */
export function formatReport(report: EnvReport): string {
  const lines: string[] = [];
  for (const g of report.groups) {
    const mark = g.ok ? "✓" : g.level === "requis" ? "✗" : "!";
    lines.push(`${mark} ${g.label}${g.ok ? "" : g.level === "facultatif" ? "" : ` : ${g.impact}`}`);
    for (const v of g.vars) {
      if (v.state === "ok") continue;
      if (v.state === "absent" && v.optional) {
        if (g.level !== "facultatif") lines.push(`    · ${v.name} (facultative) : ${v.where}`);
        continue;
      }
      const what = v.state === "absent" ? "manque" : v.problem;
      lines.push(`    - ${v.name} ${what}. Où la trouver : ${v.where}`);
    }
  }
  lines.push("");
  lines.push(
    report.ok
      ? "Tout l'essentiel est là. Les lignes « ! » coupent seulement une fonction."
      : "Il manque des variables indispensables (lignes ✗) : Elio ne peut pas tourner sans elles.",
  );
  return lines.join("\n");
}
