import { cookies } from "next/headers";
import { exchangeCode } from "@/lib/calendars/outlook";
import { saveAccount } from "@/lib/calendars/store";
import { consumeToken } from "@/lib/googleLink";
import { clearStateCookie, microsoftResultPage, msCallbackUrl, MS_STATE_COOKIE, type MsOutcome } from "@/lib/microsoftOAuth";

/**
 * Retour de Microsoft : le state (jeton à usage unique, identique au cookie posé au départ) désigne l'utilisateur.
 * Le refresh token est enregistré chiffré ; il n'est jamais renvoyé ni loggé.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const state = url.searchParams.get("state");
  const expected = (await cookies()).get(MS_STATE_COOKIE)?.value;
  const flow = state && state === expected ? await consumeToken(state, ["ms_app"]) : null;
  if (!flow) return done("expired");

  const code = url.searchParams.get("code");
  if (!code) return done(url.searchParams.get("error") === "access_denied" ? "cancelled" : "error");

  try {
    const { refreshToken, account } = await exchangeCode(code, msCallbackUrl(req));
    if (!refreshToken) return done("error");
    await saveAccount(flow.userId, "outlook", { label: account, secret: refreshToken });
    return done("connected", account);
  } catch (err) {
    console.error("Microsoft callback", (err as Error).message);
    return done("error");
  }
}

function done(outcome: MsOutcome, account: string | null = null) {
  const res = microsoftResultPage(outcome, account);
  res.headers.append("set-cookie", clearStateCookie);
  return res;
}
