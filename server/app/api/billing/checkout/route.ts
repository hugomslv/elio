import { route } from "@/lib/api";
import { createCheckout } from "@/lib/billing";

/** Corps optionnel : { "plan": "monthly" | "yearly" }. Renvoie { url } vers la page de paiement Stripe. */
export const POST = route(async (ctx, req) => {
  const body = (await req.json().catch(() => ({}))) as { plan?: string };
  return { url: await createCheckout(ctx, body.plan === "yearly" ? "yearly" : "monthly", req) };
});
