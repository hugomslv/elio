import { redirect } from "next/navigation";
import { cache } from "react";
import { loadCtx, type Ctx } from "@/lib/orchestrator";
import { authClient } from "@/lib/session";

/**
 * Contexte de l'utilisateur connecté au site (cookie Supabase), vérifié comme sur la page /compte.
 * Le proxy renvoie déjà vers /login avec la bonne adresse de retour ; ceci n'est qu'un filet.
 * Mis en cache le temps d'une requête : la mise en page et la page le demandent toutes les deux.
 */
export const tableauCtx = cache(async (): Promise<Ctx> => {
  const { data } = await (await authClient()).auth.getUser();
  if (!data.user) redirect("/login?next=/tableau");
  return loadCtx(data.user.id);
});
