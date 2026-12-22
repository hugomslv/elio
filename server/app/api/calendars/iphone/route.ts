import { route } from "@/lib/api";
import { linkedAccounts } from "@/lib/calendars";
import { pruneEvents } from "@/lib/calendars/iphone";
import { calendarsView, removeAccount, saveAccount } from "@/lib/calendars/store";
import { db, unwrap } from "@/lib/db";
import type { Ctx } from "@/lib/orchestrator";

async function view(ctx: Ctx) {
  return calendarsView(!!ctx.google, !!ctx.profile.hyperplanning_url, await linkedAccounts(ctx.userId));
}

/** Relie l'agenda de l'iPhone : l'autorisation est donnée sur le téléphone, il n'y a pas de secret à garder. */
export const POST = route(async (ctx) => {
  await pruneEvents(ctx.userId);
  await saveAccount(ctx.userId, "iphone", { label: null, secret: null });
  return view(ctx);
});

/**
 * Délie l'agenda de l'iPhone et efface la photo de l'agenda. Ce qu'Elio y a créé reste sur le téléphone,
 * et reste connu d'Elio pour un prochain branchement.
 */
export const DELETE = route(async (ctx) => {
  await removeAccount(ctx.userId, "iphone");
  unwrap(await db().from("device_calendars").delete().eq("owner", ctx.userId).select("owner"));
  return view(ctx);
});
