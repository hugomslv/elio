import { HttpError, route } from "@/lib/api";
import { DELETE_CONFIRMATION, deleteAccount, realDeletionDeps } from "@/lib/accountDeletion";
import { sameOrigin } from "@/lib/googleOAuth";

/**
 * Supprime le compte et tout ce qu'Elio garde (ELIO-40). Corps : { "confirm": "SUPPRIMER" }.
 * Après un échec partiel, le même appel reprend là où il s'est arrêté.
 * Depuis le site (cookie), l'origine doit être ce site : en plus de SameSite et du preflight CORS, aucune page
 * tierce ne peut déclencher la suppression. L'app mobile envoie son jeton et pas d'en-tête Origin.
 */
export const DELETE = route(async (ctx, req) => {
  if (!sameOrigin(req)) throw new HttpError(403, "Demande refusée : elle ne vient pas d'Elio.");
  const body = (await req.json().catch(() => null)) as { confirm?: unknown } | null;
  if (body?.confirm !== DELETE_CONFIRMATION) throw new HttpError(400, `Confirme en envoyant « ${DELETE_CONFIRMATION} ».`);
  try {
    return { deleted: true, ...(await deleteAccount(ctx.userId, realDeletionDeps)) };
  } catch (err) {
    console.error("account deletion failed", ctx.userId, (err as Error).message);
    throw new HttpError(502, "La suppression n'a pas pu aller au bout. Réessaie dans un instant : rien n'est perdu à relancer.");
  }
});
