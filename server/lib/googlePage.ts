// Pages affichées dans le navigateur pendant la connexion Google lancée depuis l'app mobile :
// confirmation avant de partir chez Google, puis résultat (qui invite à revenir dans Elio via elio://).

export const APP_RETURN_URL = "elio://google-connected";

type Outcome = "connected" | "gmail_missing" | "cancelled" | "refused" | "expired" | "error";

const COPY: Record<Outcome, { title: string; text: string; ok: boolean }> = {
  connected: {
    title: "Google Agenda est connecté",
    text: "Elio peut maintenant ranger tes rendez-vous et tes tâches dans ton agenda. Tu peux revenir dans l'app.",
    ok: true,
  },
  gmail_missing: {
    title: "Gmail n'est pas activé",
    text: "Google est bien relié, mais sans l'accès à tes mails. Relance depuis les réglages d'Elio et coche les deux cases Gmail.",
    ok: false,
  },
  cancelled: {
    title: "Connexion annulée",
    text: "Rien n'a été connecté. Tu pourras réessayer quand tu veux depuis les réglages d'Elio.",
    ok: false,
  },
  refused: {
    title: "Rien n'a été connecté",
    text: "Bien vu. Ce lien ne servira plus. Si tu ne l'as pas demandé toi-même, ne le rouvre pas et ignore les messages qui te le renvoient.",
    ok: false,
  },
  expired: {
    title: "Ce lien a expiré",
    text: "Pour ta sécurité, il ne sert qu'une fois et pendant 10 minutes. Relance la connexion depuis les réglages d'Elio.",
    ok: false,
  },
  error: {
    title: "Ça n'a pas marché",
    text: "Google n'a pas confirmé la connexion. Réessaie depuis les réglages d'Elio dans un instant.",
    ok: false,
  },
};

/** Statut renvoyé à l'app : « refused » reste une annulation pour elle. */
const APP_STATUS: Record<Exclude<Outcome, "connected">, string> = {
  gmail_missing: "gmail_missing",
  cancelled: "cancelled",
  refused: "cancelled",
  expired: "expired",
  error: "error",
};

/** Échappe une valeur insérée dans le HTML (l'e-mail vient de Google ou de la base). */
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export const ICONS = {
  check: '<path d="M7 12.5l3.2 3.2L17 9" />',
  alert: '<path d="M12 7.5v5.5" /><path d="M12 16.5h.01" />',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="3" /><path d="M4.5 7.5l7.5 5.5 7.5-5.5" />',
  calendar: '<rect x="4" y="5.5" width="16" height="14" rx="3" /><path d="M4 10h16" /><path d="M8.5 3.5v4" /><path d="M15.5 3.5v4" />',
};

export type Shell = { title: string; tone: "ok" | "warn" | "neutral"; icon: keyof typeof ICONS; body: string; script?: string };

/** Gabarit commun : carte centrée, couleurs d'Elio, mode sombre, animations discrètes. */
export function shell({ title, tone, icon, body, script }: Shell): string {
  const state = { ok: ["#3f7d5a", "rgba(63,125,90,.12)", "#6cc093", "rgba(108,192,147,.14)"], warn: ["#e8572f", "rgba(232,87,47,.12)", "#ff7a50", "rgba(255,122,80,.16)"], neutral: ["#5468c4", "rgba(84,104,196,.12)", "#8c9cf0", "rgba(140,156,240,.16)"] }[tone];
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#f5f2ec" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#121110" media="(prefers-color-scheme: dark)">
<title>${title} · Elio</title>
<style>
  :root {
    --bg: #f5f2ec; --surface: #fffdf9; --ink: #1c1a17; --ink-2: #6f6a62; --line: rgba(28,26,23,.08);
    --accent: #e8572f; --state: ${state[0]}; --state-soft: ${state[1]};
    --shadow: 0 1px 2px rgba(28,26,23,.04), 0 12px 32px rgba(28,26,23,.08);
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #121110; --surface: #1c1b19; --ink: #f3efe8; --ink-2: #a8a197; --line: rgba(243,239,232,.1);
      --accent: #ff7a50; --state: ${state[2]}; --state-soft: ${state[3]};
      --shadow: 0 1px 2px rgba(0,0,0,.3), 0 12px 32px rgba(0,0,0,.4);
    }
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; background: var(--bg); color: var(--ink); }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif;
    -webkit-font-smoothing: antialiased; display: grid; place-items: center;
    padding: calc(env(safe-area-inset-top, 0px) + 24px) 24px calc(env(safe-area-inset-bottom, 0px) + 24px);
  }
  main {
    width: 100%; max-width: 380px; background: var(--surface); border-radius: 28px; box-shadow: var(--shadow);
    padding: 40px 28px 28px; text-align: center; animation: rise .5s cubic-bezier(.2,.8,.2,1) both;
  }
  .badge {
    width: 72px; height: 72px; margin: 0 auto 22px; border-radius: 50%; background: var(--state-soft);
    display: grid; place-items: center; animation: pop .6s .15s cubic-bezier(.2,1.4,.4,1) both;
  }
  .badge svg { width: 36px; height: 36px; stroke: var(--state); stroke-width: 2.4; fill: none; stroke-linecap: round; stroke-linejoin: round; }
  .eyebrow { font-size: 13px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--accent); margin: 0; }
  h1 { font-family: "SF Pro Display", -apple-system, system-ui, sans-serif; font-size: 26px; line-height: 1.15; letter-spacing: -.02em; margin: 6px 0 10px; overflow-wrap: anywhere; }
  p.text { color: var(--ink-2); font-size: 16px; line-height: 1.45; margin: 0 0 28px; }
  .account {
    display: inline-block; margin: 2px 0 0; padding: 6px 12px; border-radius: 999px; background: var(--state-soft);
    color: var(--ink); font-weight: 600; font-size: 16px; overflow-wrap: anywhere;
  }
  .button {
    display: block; width: 100%; padding: 16px; border: 0; border-radius: 16px; background: var(--accent); color: #fff;
    font: inherit; font-weight: 600; font-size: 17px; text-decoration: none; cursor: pointer;
    transition: transform .15s ease, opacity .15s ease;
  }
  .button:active { transform: scale(.98); opacity: .9; }
  .quiet {
    display: block; width: 100%; margin-top: 10px; padding: 14px; border: 0; background: none; color: var(--ink-2);
    font: inherit; font-size: 15px; font-weight: 500; cursor: pointer; border-radius: 14px;
  }
  .quiet:active { background: var(--line); }
  .fine { color: var(--ink-2); font-size: 13px; line-height: 1.4; margin: 18px 0 0; padding-top: 16px; border-top: 1px solid var(--line); }
  @keyframes rise { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
  @keyframes pop { from { transform: scale(.6); opacity: 0; } to { transform: none; opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { main, .badge { animation: none; } }
</style>
</head>
<body>
<main>
  <div class="badge" aria-hidden="true"><svg viewBox="0 0 24 24">${ICONS[icon]}</svg></div>
  <p class="eyebrow">Elio</p>
${body}
</main>${script ? `\n<script>${script}</script>` : ""}
</body>
</html>`;
}

/** En-têtes communs : jamais en cache, jamais dans un cadre (pas de clic piégé sur le bouton). */
export const HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store",
  "x-frame-options": "DENY",
  "content-security-policy": "frame-ancestors 'none'",
};

/** Texte du succès quand Gmail vient d'être connecté (ELIO-18). */
const GMAIL_COPY = {
  title: "Gmail est connecté",
  text: "Elio va trier tes mails, repérer tes colis et préparer des réponses. Rien ne part sans ton accord. Tu peux revenir dans l'app.",
};

/**
 * Résultat de la connexion. Après succès, `googleEmail` dit quel compte Google vient d'être relié,
 * et `gmail` précise que l'accès aux mails a été accordé.
 */
export function googleResultPage(outcome: Outcome, googleEmail?: string | null, opts: { gmail?: boolean } = {}): Response {
  const gmail = outcome === "connected" && opts.gmail;
  const { title, text, ok } = gmail ? { ...GMAIL_COPY, ok: true } : COPY[outcome];
  const back = outcome === "connected" ? APP_RETURN_URL : `${APP_RETURN_URL}?status=${APP_STATUS[outcome]}`;
  const service = gmail ? "Gmail" : "Google Agenda";
  const heading = ok && googleEmail ? `${service} de <span class="account">${escapeHtml(googleEmail)}</span> connecté à Elio` : title;
  const html = shell({
    title,
    tone: ok ? "ok" : "warn",
    icon: ok ? "check" : "alert",
    body: `  <h1>${heading}</h1>
  <p class="text">${text}</p>
  <a class="button" href="${back}">Revenir dans Elio</a>`,
    script: `setTimeout(function () { location.href = ${JSON.stringify(back)}; }, ${ok ? 1600 : 900});`,
  });
  // no-referrer : le jeton ne doit pas fuiter vers une autre page.
  return new Response(html, { status: ok ? 200 : 400, headers: { ...HEADERS, "referrer-policy": "no-referrer" } });
}

/**
 * Confirmation avant de partir chez Google : on montre à quel compte Elio l'agenda sera relié,
 * pour qu'un lien envoyé par quelqu'un d'autre ne relie pas ton agenda à son compte.
 * Le jeton n'est consommé qu'à l'envoi du formulaire (POST), jamais à l'affichage.
 */
export function googleConfirmPage(token: string, accountEmail: string | null, opts: { gmail?: boolean } = {}): Response {
  // E-mail complet, pas masqué : avec « x•••@gmail.com », un attaquant n'aurait qu'à créer un compte Elio
  // qui commence par la même lettre chez le même fournisseur pour passer pour la victime. Seul le
  // propriétaire du jeton (ou celui à qui il l'envoie) voit cette page, donc on ne révèle que son propre e-mail.
  const account = accountEmail ? `<span class="account">${escapeHtml(accountEmail)}</span>` : "ton compte Elio";
  const t = escapeHtml(token);
  const what = opts.gmail ? "Gmail" : "Google Agenda";
  const intro = opts.gmail
    ? `Tu vas permettre à Elio de lire tes mails et d'envoyer les réponses que tu valides, pour le compte Elio<br>${account}`
    : `Tu vas connecter ton Google Agenda au compte Elio<br>${account}`;
  const html = shell({
    title: `Connecter ${what}`,
    tone: "neutral",
    icon: opts.gmail ? "mail" : "calendar",
    body: `  <h1>Connecter ${what}</h1>
  <p class="text">${intro}</p>
  <form method="post" action="/api/google/start">
    <input type="hidden" name="t" value="${t}">${opts.gmail ? '\n    <input type="hidden" name="scope" value="gmail">' : ""}
    <button class="button" type="submit" name="action" value="continue">Continuer avec Google</button>
    <button class="quiet" type="submit" name="action" value="refuse">Ce n'est pas moi</button>
  </form>
  <p class="fine">${opts.gmail ? "Elio ne modifie rien dans ta boîte et n'envoie jamais un mail sans ton accord. " : ""}Si tu n'as pas demandé cette connexion depuis l'app Elio, appuie sur « Ce n'est pas moi » : le lien sera annulé.</p>`,
  });
  // same-origin (et pas no-referrer) : sinon le navigateur enverrait « Origin: null » avec le formulaire.
  return new Response(html, { status: 200, headers: { ...HEADERS, "referrer-policy": "same-origin" } });
}
