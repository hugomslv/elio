import { llmsTxt } from "@/lib/site";

export const dynamic = "force-static";

/** Résumé factuel d'Elio pour les assistants IA. */
export function GET() {
  return new Response(llmsTxt(), { headers: { "content-type": "text/plain; charset=utf-8" } });
}
