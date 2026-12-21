import { HttpError, route } from "@/lib/api";
import { uuidSegments } from "@/lib/peopleMedia-core";
import { confirmPhoto, deletePhoto, PhotoRefused } from "@/lib/peopleMedia";

const NOT_FOUND = "photo introuvable";

/** Confirme que l'envoi est terminé : la photo devient visible sur la fiche. */
export const POST = route(async (ctx, req) => {
  const [personId, photoId] = uuidSegments(req);
  try {
    const photo = personId && photoId && (await confirmPhoto(ctx, personId, photoId));
    if (!photo) throw new HttpError(404, NOT_FOUND);
    return photo;
  } catch (err) {
    if (err instanceof PhotoRefused) throw new HttpError(400, err.message);
    throw err;
  }
});

/** Supprime la photo et son objet dans Storage. */
export const DELETE = route(async (ctx, req) => {
  const [personId, photoId] = uuidSegments(req);
  if (!personId || !photoId || !(await deletePhoto(ctx, personId, photoId))) throw new HttpError(404, NOT_FOUND);
  return { ok: true };
});
