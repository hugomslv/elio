import { route } from "@/lib/api";
import { answerMessage } from "@/lib/message";

export const maxDuration = 60;

// Réponse : { reply, saved } (voir lib/message.ts).
export const POST = route(answerMessage);
