import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Connexion Google et Outlook depuis l'app : le navigateur système n'a pas la session, ces routes vérifient leur propre jeton.
 * /api/health : état du déploiement, que des booléens (aucune valeur, aucune donnée).
 * /api/waitlist : inscription publique à la liste d'attente (validée et limitée dans la route).
 * /api/offre : réponses anonymes au test de prix (validées et limitées dans la route).
 * /api/fixed-code : connexion du compte de démonstration d'Apple (éteinte par défaut, vérifiée et limitée dans la route).
 * /api/mcp : serveur MCP en lecture seule, qui vérifie son propre jeton personnel (lib/mcpTokens.ts).
 */
const PUBLIC_API = new Set([
  "/api/google/start",
  "/api/google/callback",
  "/api/microsoft/start",
  "/api/microsoft/callback",
  "/api/health",
  "/api/fixed-code",
  "/api/mcp",
  "/api/waitlist",
  "/api/offre",
  "/api/elio",
]);

/** Site vitrine et webhooks (Stripe, Telegram : chacun vérifie sa signature ou son secret) : accessibles sans compte. */
const PUBLIC_PATHS = new Set(["/", "/prix", "/offre", "/merci", "/mentions-legales", "/confidentialite", "/aide", "/cgv", "/api/stripe/webhook", "/api/telegram/webhook"]);

/** Rafraîchit la session Supabase et renvoie vers /login si personne n'est connecté. */
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC_PATHS.has(pathname)) return NextResponse.next();
  if (pathname.startsWith("/api/cron/")) return NextResponse.next(); // vérifié dans la route (CRON_SECRET)
  if (PUBLIC_API.has(pathname)) return NextResponse.next();
  // L'app mobile envoie son jeton : la route le vérifie elle-même (lib/session.ts).
  if (pathname.startsWith("/api/") && req.headers.get("authorization")?.startsWith("Bearer ")) return NextResponse.next();

  let res = NextResponse.next({ request: req });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        for (const c of list) req.cookies.set(c.name, c.value);
        res = NextResponse.next({ request: req });
        for (const c of list) res.cookies.set(c.name, c.value, c.options);
      },
    },
  });
  const { data } = await supabase.auth.getUser();
  if (data.user) return res;
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "non connecté" }, { status: 401 });
  return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(pathname)}`, req.url));
}

/** Fichiers publics (robots.txt, sitemap.xml, llms.txt, image de partage, images de public/landing/) : jamais de connexion. */
export const config = {
  matcher: ["/((?!login|manifest.webmanifest|sw.js|icon|apple-icon|robots.txt|sitemap.xml|llms.txt|opengraph-image|landing/|_next/).*)"],
};
