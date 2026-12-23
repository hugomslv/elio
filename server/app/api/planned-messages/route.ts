import { route } from "@/lib/api";
import { plannedViews } from "@/lib/plannedMessages";

/** Messages à envoyer, avec leurs prochaines dates et le texte de chacune : l'app pose les notifs (ELIO-62). */
export const GET = route(async (ctx) => plannedViews(ctx));
