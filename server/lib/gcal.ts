// Google Agenda par l'API REST. Chaque utilisateur connecte son propre compte Google (refresh token dans profiles).

// Les événements de l'agenda (lecture, création, déplacement) sont dans calendars/google.ts.

export const SCOPES = ["https://www.googleapis.com/auth/calendar", "openid", "email"];

/**
 * Scopes Gmail minimaux (ELIO-18) : lire les mails (restreint) et envoyer une réponse validée (sensible).
 * Pas de gmail.compose ni gmail.modify : les brouillons restent dans Elio, rien n'est modifié dans la boîte.
 */
export const GMAIL_SCOPES = ["https://www.googleapis.com/auth/gmail.readonly", "https://www.googleapis.com/auth/gmail.send"];

/** Le jeu de scopes accordé couvre-t-il Gmail (lecture et envoi) ? */
export function hasGmailScopes(granted: string[]): boolean {
  return GMAIL_SCOPES.every((s) => granted.includes(s));
}

/**
 * Gmail activé seulement quand il a été demandé ET accordé. Reconnecter l'agenda seul ne réactive pas Gmail
 * (même si Google garde l'accord grâce à l'autorisation incrémentale) ; s'il n'est plus accordé, on le coupe.
 */
export function gmailUpdate(requested: boolean, granted: boolean): { gmail_enabled?: boolean } {
  if (requested) return { gmail_enabled: granted };
  return granted ? {} : { gmail_enabled: false };
}

export type GoogleAccount = { refreshToken: string; calendarId: string };

const cache = new Map<string, { token: string; exp: number }>();

export async function accessToken(acc: GoogleAccount): Promise<string> {
  const hit = cache.get(acc.refreshToken);
  if (hit && hit.exp > Date.now() + 60_000) return hit.token;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env("GOOGLE_CLIENT_ID"),
      client_secret: env("GOOGLE_CLIENT_SECRET"),
      refresh_token: acc.refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error(`Google OAuth : ${res.status} ${await res.text()}`);
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cache.set(acc.refreshToken, { token: json.access_token, exp: Date.now() + json.expires_in * 1000 });
  return json.access_token;
}

/**
 * URL de consentement Google. `state` relie le retour au bon utilisateur.
 * Autorisation incrémentale : `include_granted_scopes` garde ce qui est déjà accordé (Agenda, Gmail),
 * et Google ne redemande que les nouveaux scopes. Avec `gmail`, on demande aussi Gmail.
 */
export function consentUrl(redirectUri: string, state: string, opts: { gmail?: boolean } = {}): string {
  return (
    "https://accounts.google.com/o/oauth2/v2/auth?" +
    new URLSearchParams({
      client_id: env("GOOGLE_CLIENT_ID"),
      redirect_uri: redirectUri,
      response_type: "code",
      scope: [...SCOPES, ...(opts.gmail ? GMAIL_SCOPES : [])].join(" "),
      access_type: "offline",
      include_granted_scopes: "true",
      prompt: "consent",
      state,
    })
  );
}

/**
 * E-mail du compte Google lu dans l'id_token (OpenID Connect, scope « email »), ou null.
 * Pas de vérification de signature : on ne lit que l'id_token reçu directement de Google en HTTPS
 * en échange du code, ce que la norme OpenID Connect autorise (§3.1.3.7).
 */
export function emailFromIdToken(idToken: string | undefined): string | null {
  const payload = idToken?.split(".")[1];
  if (!payload) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { email?: unknown; email_verified?: unknown };
    return typeof claims.email === "string" && claims.email_verified !== false ? claims.email : null;
  } catch {
    return null;
  }
}

/** Échange le code de retour contre le refresh token, l'e-mail du compte Google relié et les scopes accordés. */
export async function exchangeCode(
  code: string,
  redirectUri: string,
): Promise<{ refreshToken?: string; email: string | null; scopes: string[] }> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env("GOOGLE_CLIENT_ID"),
      client_secret: env("GOOGLE_CLIENT_SECRET"),
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) throw new Error(`Google OAuth : ${res.status} ${await res.text()}`);
  const json = (await res.json()) as { refresh_token?: string; id_token?: string; scope?: string };
  // L'utilisateur peut décocher certains scopes : on garde ce que Google a réellement accordé.
  return { refreshToken: json.refresh_token, email: emailFromIdToken(json.id_token), scopes: json.scope?.split(" ").filter(Boolean) ?? [] };
}

/**
 * Révoque l'accès chez Google. Un jeton déjà invalide (révoqué depuis le compte Google) n'est pas une erreur.
 * Renvoie false si Google n'a pas pu être joint : on déconnecte quand même côté Elio.
 */
export async function revokeToken(refreshToken: string): Promise<boolean> {
  cache.delete(refreshToken);
  try {
    const res = await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: refreshToken }),
    });
    if (res.ok || res.status === 400) return true;
    console.error("Google revoke", res.status, await res.text());
    return false;
  } catch (err) {
    console.error("Google revoke", err);
    return false;
  }
}

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} manquant`);
  return v;
}
