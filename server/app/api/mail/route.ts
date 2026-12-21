import { route } from "@/lib/api";
import { mailOverview } from "@/lib/mail";

/** Écran Courrier : colis à venir, mails importants résumés, réponses à valider. */
export const GET = route(async (ctx) => mailOverview(ctx));
