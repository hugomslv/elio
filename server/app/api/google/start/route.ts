import { googleResultPage } from "@/lib/googlePage";
import { consumeToken } from "@/lib/googleLink";
import { redirectToGoogle } from "@/lib/googleOAuth";

/** Lien ouvert par l'app mobile : vérifie le jeton à usage unique puis part chez Google. */
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("t");
  const link = token ? await consumeToken(token, ["link"]) : null;
  if (!link) return googleResultPage("expired");
  return redirectToGoogle(req, link.userId, "app");
}
