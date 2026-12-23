import { route } from "@/lib/api";
import { importantDates, regionOf } from "@/lib/dates";
import { addDays, todayLocal, userTimeZone } from "@/lib/time";

/** Fêtes, jours fériés et vacances scolaires qui concernent l'utilisateur, du mois passé à un peu plus d'un an. */
export const GET = route(async (ctx) => {
  const today = todayLocal(Date.now(), userTimeZone(ctx.profile.timezone));
  const region = regionOf(ctx.profile.settings, ctx.profile.timezone);
  return { region, dates: importantDates(region, addDays(today, -31), addDays(today, 400)) };
});
