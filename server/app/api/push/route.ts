import type { PushSubscription } from "web-push";
import { route } from "@/lib/api";
import { saveSubscription } from "@/lib/push";

export const POST = route(async (ctx, req) => {
  await saveSubscription(ctx.userId, (await req.json()) as PushSubscription);
  return { ok: true };
});
