// Code de connexion que Supabase ne connaît pas : le serveur d'Elio le vérifie et rend un jeton à usage unique.
// Sert au compte de démonstration confié à Apple. L'app ne sait pas quelle adresse c'est : elle demande pour tout code
// refusé, et le serveur répond pareil à tout le monde. Sans module React Native, testé dans tests/fixedCode.test.ts.

import type { AuthErrorLike } from "./authErrors";

const TIMEOUT_MS = 10_000;

/** Le code lui-même a été refusé ; hors ligne ou freiné par Supabase, redemander ailleurs n'aurait pas de sens. */
export function codeRefused(err: AuthErrorLike): boolean {
  const status = err.status ?? 0;
  return err.name !== "AuthRetryableFetchError" && status >= 400 && status < 500 && status !== 429;
}

/** Le jeton à échanger contre une session, ou null (refus, panne, hors ligne). Ne lève jamais d'erreur. */
export async function fixedCodeToken(apiUrl: string, email: string, code: string, send: typeof fetch = fetch): Promise<string | null> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const res = await send(`${apiUrl}/api/fixed-code`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ email, code }),
      signal: abort.signal,
    });
    if (!res.ok) return null;
    const { token } = (await res.json()) as { token?: unknown };
    return typeof token === "string" && token ? token : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
