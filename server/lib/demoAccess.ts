// Ouverture du compte de démonstration : adresse et code fixes, vérifiés ici, échangés contre un jeton Supabase à usage unique.

import { DEMO_ATTEMPTS_PER_DAY, DEMO_FLAG, demoConfig, normalizeEmail, sameSecret } from "./demoAccess-core";
import { db } from "./db";
import { todayLocal } from "./time";

/** Code Postgres : la clé primaire existe déjà. */
const TAKEN = "23505";
const SLOTS = Array.from({ length: DEMO_ATTEMPTS_PER_DAY }, (_, i) => `demo-${i + 1}`);

/**
 * Réserve un des essais du jour. Chaque essai est une ligne (jour, « demo-N ») de site_chat_visitors : la clé primaire garantit
 * qu'on ne dépasse jamais le plafond, même avec des appels simultanés ou plusieurs instances du serveur. Aucune adresse IP n'y est
 * écrite et les compteurs du chat du site n'en dépendent pas. Base injoignable ou migration 017 absente : refusé.
 */
export async function takeDemoAttempt(now = Date.now()): Promise<boolean> {
  // Même jour que la fonction SQL du chat, qui efface les lignes des jours passés.
  const day = todayLocal(now, "Europe/Zurich");
  const table = () => db().from("site_chat_visitors");
  const used = await table().select("visitor").eq("day", day).in("visitor", SLOTS);
  if (used.error) return failed("compteur illisible", used.error.code);
  const taken = new Set((used.data as { visitor: string }[]).map((r) => r.visitor));
  for (const visitor of SLOTS) {
    if (taken.has(visitor)) continue;
    const { error } = await table().insert({ day, visitor, answers: 1 });
    if (!error) {
      // Premier essai du jour : les lignes des jours passés ne servent plus.
      if (!taken.size) await table().delete().lt("day", day).in("visitor", SLOTS);
      return true;
    }
    if (error.code !== TAKEN) return failed("compteur illisible", error.code);
  }
  return failed("plafond d'essais du jour atteint");
}

/** Trace pour nous seulement : jamais l'adresse ni le code reçus. */
function failed(why: string, code?: string): false {
  console.warn("demo-access", why, ...(code ? [code] : []));
  return false;
}

/** Jeton à usage unique du compte de démonstration, ou null. L'appelant répond pareil dans tous les cas de refus. */
export async function demoToken(email: string, code: string): Promise<string | null> {
  const config = demoConfig(process.env);
  if (!config || !sameSecret(normalizeEmail(email), config.email)) return null;
  // Compté avant de comparer le code : un essai coûte toujours une place.
  if (!(await takeDemoAttempt())) return null;
  if (!sameSecret(code, config.code)) return null;

  // « recovery » et pas « magiclink » : pour une adresse sans compte, magiclink en créerait un, recovery répond 404.
  // Aucun e-mail ne part. Le jeton est de la même famille qu'un code de connexion : l'app l'échange avec le type « email ».
  const { data, error } = await db().auth.admin.generateLink({ type: "recovery", email: config.email });
  if (error) {
    failed("compte introuvable ou Supabase en panne", error.code);
    return null;
  }
  // Seul un compte préparé par scripts/seed-demo.ts s'ouvre : une variable mal remplie ne donne pas accès à un vrai compte.
  if (data.user?.app_metadata?.[DEMO_FLAG] !== true || normalizeEmail(data.user.email ?? "") !== config.email) {
    failed("ce compte n'est pas celui de démonstration");
    return null;
  }
  return data.properties.hashed_token;
}
