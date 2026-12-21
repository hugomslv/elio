// Page affichée dans le navigateur à la fin de la connexion Google lancée depuis l'app mobile.
// Elle invite à revenir dans Elio (lien elio://) et tente d'y revenir toute seule.

export const APP_RETURN_URL = "elio://google-connected";

type Outcome = "connected" | "cancelled" | "expired" | "error";

const COPY: Record<Outcome, { title: string; text: string; ok: boolean }> = {
  connected: {
    title: "Google Agenda est connecté",
    text: "Elio peut maintenant ranger tes rendez-vous et tes tâches dans ton agenda. Tu peux revenir dans l'app.",
    ok: true,
  },
  cancelled: {
    title: "Connexion annulée",
    text: "Rien n'a été connecté. Tu pourras réessayer quand tu veux depuis les réglages d'Elio.",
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

export function googleResultPage(outcome: Outcome): Response {
  const { title, text, ok } = COPY[outcome];
  const back = ok ? APP_RETURN_URL : `${APP_RETURN_URL}?status=${outcome}`;
  const icon = ok
    ? '<path d="M7 12.5l3.2 3.2L17 9" />'
    : '<path d="M12 7.5v5.5" /><path d="M12 16.5h.01" />';
  const html = `<!DOCTYPE html>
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
    --bg: #f5f2ec; --surface: #fffdf9; --ink: #1c1a17; --ink-2: #6f6a62;
    --accent: #e8572f; --state: ${ok ? "#3f7d5a" : "#e8572f"}; --state-soft: ${ok ? "rgba(63,125,90,.12)" : "rgba(232,87,47,.12)"};
    --shadow: 0 1px 2px rgba(28,26,23,.04), 0 12px 32px rgba(28,26,23,.08);
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #121110; --surface: #1c1b19; --ink: #f3efe8; --ink-2: #a8a197;
      --accent: #ff7a50; --state: ${ok ? "#6cc093" : "#ff7a50"}; --state-soft: ${ok ? "rgba(108,192,147,.14)" : "rgba(255,122,80,.16)"};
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
  h1 { font-family: "SF Pro Display", -apple-system, system-ui, sans-serif; font-size: 26px; line-height: 1.15; letter-spacing: -.02em; margin: 6px 0 10px; }
  p.text { color: var(--ink-2); font-size: 16px; line-height: 1.45; margin: 0 0 28px; }
  a.button {
    display: block; padding: 16px; border-radius: 16px; background: var(--accent); color: #fff;
    font-weight: 600; font-size: 17px; text-decoration: none; transition: transform .15s ease, opacity .15s ease;
  }
  a.button:active { transform: scale(.98); opacity: .9; }
  @keyframes rise { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
  @keyframes pop { from { transform: scale(.6); opacity: 0; } to { transform: none; opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { main, .badge { animation: none; } }
</style>
</head>
<body>
<main>
  <div class="badge" aria-hidden="true"><svg viewBox="0 0 24 24">${icon}</svg></div>
  <p class="eyebrow">Elio</p>
  <h1>${title}</h1>
  <p class="text">${text}</p>
  <a class="button" href="${back}">Revenir dans Elio</a>
</main>
<script>setTimeout(function () { location.href = ${JSON.stringify(back)}; }, 900);</script>
</body>
</html>`;
  return new Response(html, {
    status: ok ? 200 : 400,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" },
  });
}
