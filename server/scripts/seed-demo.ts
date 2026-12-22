// Crée ou remet à neuf le compte de démonstration confié à l'examinateur d'Apple (docs/mise-en-route.md, étape 13).
// Usage : npm run demo:seed (dit ce qui serait fait), puis npm run demo:seed -- --oui (le fait). Lit .env.local.
// Ne touche qu'au compte de DEMO_ACCOUNT_EMAIL, et refuse s'il appartient déjà à quelqu'un. N'affiche ni l'adresse ni le code.

import { createClient } from "@supabase/supabase-js";
import { demoCodeProblem, demoConfig, demoEmailProblem, normalizeEmail } from "../lib/demoAccess-core.ts";
import { demoAccount, seedDemo } from "../lib/demoSeed.ts";

async function main(): Promise<void> {
  const env = process.env;
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY manquent dans .env.local.");
  const config = demoConfig(env);
  if (!config) {
    const email = demoEmailProblem(normalizeEmail(env.DEMO_ACCOUNT_EMAIL ?? ""));
    const code = demoCodeProblem(env.DEMO_ACCOUNT_CODE?.trim() ?? "");
    throw new Error([email && `DEMO_ACCOUNT_EMAIL ${email}.`, code && `DEMO_ACCOUNT_CODE ${code}.`].filter(Boolean).join(" "));
  }

  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  console.log(`Base : ${new URL(url).host}`);
  const { kind } = await demoAccount(client, config);
  console.log(`Compte de démonstration : ${kind}.`);
  if (!process.argv.includes("--oui")) {
    console.log("Rien n'a été modifié. Pour effacer son contenu et le remplir à neuf : npm run demo:seed -- --oui");
    return;
  }
  const written = await seedDemo(client, config);
  console.log(`Rempli : ${Object.entries(written).map(([table, n]) => `${table} ${n}`).join(", ")}.`);
}

main().catch((err: Error) => {
  console.error(err.message);
  process.exitCode = 1;
});
