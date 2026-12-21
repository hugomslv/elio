import { db } from "@/lib/db";
import { consumeToken, peekToken } from "@/lib/googleLink";
import { sameOrigin } from "@/lib/googleOAuth";
import { microsoftConfirmPage, microsoftResultPage, redirectToMicrosoft } from "@/lib/microsoftOAuth";

/**
 * Lien ouvert par l'app. On montre d'abord le compte Elio concerné (un lien envoyé par quelqu'un d'autre
 * relierait sinon ton agenda à son compte) ; le jeton n'est consommé qu'au choix fait sur la page.
 */
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("t");
  const link = token ? await peekToken(token, ["ms_link"]) : null;
  if (!token || !link) return microsoftResultPage("expired");
  const { data } = await db().auth.admin.getUserById(link.userId);
  return microsoftConfirmPage(token, data.user?.email ?? null);
}

/** Choix fait sur la page : « Continuer » part chez Microsoft, « Ce n'est pas moi » brûle le jeton. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return microsoftResultPage("expired");
  const form = await req.formData().catch(() => null);
  const token = form?.get("t");
  const link = typeof token === "string" && token ? await consumeToken(token, ["ms_link"]) : null;
  if (!link) return microsoftResultPage("expired");
  if (form?.get("action") === "refuse") return microsoftResultPage("refused");
  if (!process.env.MICROSOFT_CLIENT_ID) return microsoftResultPage("unavailable");
  return redirectToMicrosoft(req, link.userId);
}
