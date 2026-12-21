import { route } from "@/lib/api";
import { agenda, parseAgendaQuery } from "@/lib/agenda";
import { todayLocal, userTimeZone } from "@/lib/time";

/** Agenda de plusieurs jours (vue jour / semaine de l'app), en lecture seule : `?start=AAAA-MM-JJ&days=7`. */
export const GET = route((ctx, req) => {
  const { start, days } = parseAgendaQuery(req.url, todayLocal(Date.now(), userTimeZone(ctx.profile.timezone)));
  return agenda(ctx, start, days);
});
