// Tableau de bord du coût de Claude, réservé aux e-mails listés dans ADMIN_EMAILS.

import { HttpError, route } from "@/lib/api";
import { db } from "@/lib/db";
import { isAdmin, limitsFromEnv, monthSummary } from "@/lib/usage";

export const GET = route(async (ctx) => {
  const { data } = await db().auth.admin.getUserById(ctx.userId);
  if (!isAdmin(data.user?.email, process.env.ADMIN_EMAILS)) throw new HttpError(403, "réservé aux admins");
  return { limits: limitsFromEnv(), ...(await monthSummary()) };
});
