import { route } from "@/lib/api";
import { handleMessage } from "@/lib/orchestrator";

export const maxDuration = 60;

export const POST = route(async (ctx, req) => {
  const { text } = (await req.json()) as { text?: string };
  if (!text?.trim()) throw new Error("message vide");
  return { reply: await handleMessage(ctx, text.trim()) };
});
