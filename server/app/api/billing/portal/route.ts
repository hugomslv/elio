import { route } from "@/lib/api";
import { createPortal } from "@/lib/billing";

/** Renvoie { url } vers le portail client Stripe. */
export const POST = route(async (ctx, req) => ({ url: await createPortal(ctx, req) }));
