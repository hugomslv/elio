import { db } from "@/lib/db";
import { consumeToken, peekToken } from "@/lib/googleLink";
import { gmailEnabled } from "@/lib/gmailSwitch";
import { redirectToGoogle, sameOrigin } from "@/lib/googleOAuth";
import { googleConfirmPage, googleResultPage } from "@/lib/googlePage";

/**
 * Lien ouvert par l'app mobile. On ne part pas tout de suite chez Google : quelqu'un pourrait envoyer
 * son propre lien à une victime pour relier l'agenda de celle-ci à son compte Elio. On affiche d'abord
 * le compte Elio concerné ; le jeton reste valable jusqu'au choix fait sur la page (POST).
 */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const token = params.get("t");
  const link = token ? await peekToken(token, ["link"]) : null;
  if (!token || !link) return googleResultPage("expired");
  const { data } = await db().auth.admin.getUserById(link.userId);
  return googleConfirmPage(token, data.user?.email ?? null, { gmail: params.get("gmail") === "1" && gmailEnabled() });
}

/**
 * Choix fait sur la page de confirmation. Le jeton à usage unique, dans le corps du formulaire, protège du CSRF ;
 * on vérifie en plus l'origine quand le navigateur l'envoie. « Ce n'est pas moi » brûle le jeton.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return googleResultPage("expired");
  const form = await req.formData().catch(() => null);
  const token = form?.get("t");
  const link = typeof token === "string" && token ? await consumeToken(token, ["link"]) : null;
  if (!link) return googleResultPage("expired");
  if (form?.get("action") === "refuse") return googleResultPage("refused");
  return redirectToGoogle(req, link.userId, "app", { gmail: form?.get("scope") === "gmail" });
}
