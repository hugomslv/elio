import { z } from "zod";
import { HttpError, route } from "@/lib/api";
import { linkedAccounts } from "@/lib/calendars";
import { calendarsView, setPrimary } from "@/lib/calendars/store";
import type { Ctx } from "@/lib/orchestrator";

async function view(ctx: Ctx) {
  return calendarsView(!!ctx.google, !!ctx.profile.hyperplanning_url, await linkedAccounts(ctx.userId));
}

/** Agendas reliés (Google, iCloud, Outlook, iPhone) et agenda principal. Jamais de secret. */
export const GET = route(view);

const Patch = z.object({ primary: z.enum(["google", "icloud", "outlook", "iphone"]) }).strict();

/** Choisit l'agenda principal, celui qui reçoit ce qu'Elio crée. */
export const PATCH = route(async (ctx, req) => {
  const parsed = Patch.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new HttpError(400, "Agenda principal attendu : google, icloud, outlook ou iphone");
  const { primary } = parsed.data;
  if (primary === "google" && !ctx.google) throw new HttpError(400, "Connecte d'abord Google Agenda.");
  try {
    await setPrimary(ctx.userId, primary);
  } catch (err) {
    throw new HttpError(400, (err as Error).message);
  }
  return view(ctx);
});
