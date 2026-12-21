import { route } from "@/lib/api";
import { listParcels } from "@/lib/mail";

/** Colis à venir, repérés dans les mails. */
export const GET = route(async (ctx) => listParcels(ctx));
