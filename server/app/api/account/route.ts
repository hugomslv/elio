import { HttpError, route } from "@/lib/api";
import { DELETE_CONFIRMATION, deleteAccount, realDeletionDeps } from "@/lib/accountDeletion";

/**
 * Supprime le compte et tout ce qu'Elio garde (ELIO-40). Corps : { "confirm": "SUPPRIMER" }.
 * Après un échec partiel, le même appel reprend là où il s'est arrêté.
 */
export const DELETE = route(async (ctx, req) => {
  const body = (await req.json().catch(() => null)) as { confirm?: unknown } | null;
  if (body?.confirm !== DELETE_CONFIRMATION) throw new HttpError(400, `Confirme en envoyant « ${DELETE_CONFIRMATION} ».`);
  try {
    return { deleted: true, ...(await deleteAccount(ctx.userId, realDeletionDeps)) };
  } catch (err) {
    console.error("account deletion failed", ctx.userId, (err as Error).message);
    throw new HttpError(502, "La suppression n'a pas pu aller au bout. Réessaie dans un instant : rien n'est perdu à relancer.");
  }
});
