// Variables publiques lues au moment du bundle par Expo (préfixe EXPO_PUBLIC_).

function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} manque : copie mobile/.env.example vers mobile/.env et remplis-le.`);
  return value.replace(/\/+$/, "");
}

// Expo ne remplace que les accès littéraux process.env.EXPO_PUBLIC_..., d'où ces lignes explicites.
export const API_URL = required("EXPO_PUBLIC_API_URL", process.env.EXPO_PUBLIC_API_URL);
export const SUPABASE_URL = required("EXPO_PUBLIC_SUPABASE_URL", process.env.EXPO_PUBLIC_SUPABASE_URL);
export const SUPABASE_ANON_KEY = required("EXPO_PUBLIC_SUPABASE_ANON_KEY", process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY);
/** Site vitrine (abonnement). Par défaut, le même domaine que l'API. */
export const SITE_URL = (process.env.EXPO_PUBLIC_SITE_URL || API_URL).replace(/\/+$/, "");
