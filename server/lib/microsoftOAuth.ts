// Connexion d'Outlook (Microsoft Graph), même schéma que Google : lien à usage unique ouvert par l'app,
// page de confirmation, puis consentement Microsoft avec un state à usage unique, aussi posé en cookie.

import { NextResponse } from "next/server";
import { consentUrl } from "./calendars/outlook";
import { escapeHtml, HEADERS, shell } from "./googlePage";
import { issueToken } from "./googleLink";

export const MS_STATE_COOKIE = "elio_ms_state";
const COOKIE_PATH = "/api/microsoft";

export const MS_RETURN_URL = "elio://calendar-connected";

export const msCallbackUrl = (req: Request) => new URL("/api/microsoft/callback", req.url).toString();

/** Part chez Microsoft (303 : après le POST de la page de confirmation, le navigateur suit en GET). */
export async function redirectToMicrosoft(req: Request, userId: string): Promise<NextResponse> {
  const { token } = await issueToken(userId, "ms_app");
  const res = NextResponse.redirect(consentUrl(msCallbackUrl(req), token), 303);
  res.cookies.set(MS_STATE_COOKIE, token, { httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: COOKIE_PATH });
  return res;
}

/** En-tête qui efface le cookie de state. */
export const clearStateCookie = `${MS_STATE_COOKIE}=; Path=${COOKIE_PATH}; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;

export type MsOutcome = "connected" | "cancelled" | "refused" | "expired" | "error" | "unavailable";

const COPY: Record<MsOutcome, { title: string; text: string }> = {
  connected: { title: "Outlook est connecté", text: "Elio voit maintenant ton agenda Outlook. Tu peux revenir dans l'app." },
  cancelled: { title: "Connexion annulée", text: "Rien n'a été connecté. Tu pourras réessayer depuis les réglages d'Elio." },
  refused: {
    title: "Rien n'a été connecté",
    text: "Bien vu. Ce lien ne servira plus. Si tu ne l'as pas demandé toi-même, ignore les messages qui te le renvoient.",
  },
  expired: { title: "Ce lien a expiré", text: "Il ne sert qu'une fois et pendant 10 minutes. Relance la connexion depuis les réglages d'Elio." },
  error: { title: "Ça n'a pas marché", text: "Microsoft n'a pas confirmé la connexion. Réessaie dans un instant." },
  unavailable: { title: "Outlook n'est pas encore disponible", text: "Le serveur d'Elio n'est pas prêt pour Outlook. Réessaie plus tard." },
};

/** Page de résultat : renvoie vers l'app (elio://calendar-connected?provider=outlook&status=...). */
export function microsoftResultPage(outcome: MsOutcome, account?: string | null): Response {
  const ok = outcome === "connected";
  const { title, text } = COPY[outcome];
  const status = outcome === "refused" ? "cancelled" : outcome;
  const back = `${MS_RETURN_URL}?provider=outlook&status=${status}`;
  const heading = ok && account ? `Outlook de <span class="account">${escapeHtml(account)}</span> connecté à Elio` : title;
  const html = shell({
    title,
    tone: ok ? "ok" : "warn",
    icon: ok ? "check" : "alert",
    body: `  <h1>${heading}</h1>
  <p class="text">${text}</p>
  <a class="button" href="${back}">Revenir dans Elio</a>`,
    script: `setTimeout(function () { location.href = ${JSON.stringify(back)}; }, ${ok ? 1600 : 900});`,
  });
  return new Response(html, { status: ok ? 200 : 400, headers: { ...HEADERS, "referrer-policy": "no-referrer" } });
}

/** Confirmation avant de partir chez Microsoft : montre le compte Elio concerné (un lien reçu d'un tiers se voit). */
export function microsoftConfirmPage(token: string, accountEmail: string | null): Response {
  const account = accountEmail ? `<span class="account">${escapeHtml(accountEmail)}</span>` : "ton compte Elio";
  const html = shell({
    title: "Connecter Outlook",
    tone: "neutral",
    icon: "calendar",
    body: `  <h1>Connecter Outlook</h1>
  <p class="text">Tu vas connecter ton agenda Outlook au compte Elio<br>${account}</p>
  <form method="post" action="/api/microsoft/start">
    <input type="hidden" name="t" value="${escapeHtml(token)}">
    <button class="button" type="submit" name="action" value="continue">Continuer avec Microsoft</button>
    <button class="quiet" type="submit" name="action" value="refuse">Ce n'est pas moi</button>
  </form>
  <p class="fine">Si tu n'as pas demandé cette connexion depuis l'app Elio, appuie sur « Ce n'est pas moi » : le lien sera annulé.</p>`,
  });
  return new Response(html, { status: 200, headers: { ...HEADERS, "referrer-policy": "same-origin" } });
}
