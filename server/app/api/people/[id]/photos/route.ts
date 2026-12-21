// Photos d'une fiche (ELIO-27) : liste (URL signées d'une heure) et préparation d'un envoi.

import { HttpError, route } from "@/lib/api";
import { photoInput, readBody, uuidSegments } from "@/lib/peopleMedia-core";
import { listPhotos, PhotoRefused, startPhotoUpload } from "@/lib/peopleMedia";

const NOT_FOUND = "personne introuvable";

export const GET = route(async (ctx, req) => {
  const [personId] = uuidSegments(req);
  const photos = personId && (await listPhotos(ctx, personId));
  if (!photos) throw new HttpError(404, NOT_FOUND);
  return photos;
});

/** { kind: "avatar" | "gallery", memoryId? } -> URL d'envoi signée ; l'app confirme ensuite avec POST /photos/<id>. */
export const POST = route(async (ctx, req) => {
  const [personId] = uuidSegments(req);
  const body = await readBody(req, photoInput);
  if (!body) throw new HttpError(400, "photo invalide");
  try {
    const ticket = personId && (await startPhotoUpload(ctx, personId, body));
    if (!ticket) throw new HttpError(404, NOT_FOUND);
    return ticket;
  } catch (err) {
    if (err instanceof PhotoRefused) throw new HttpError(400, err.message);
    throw err;
  }
});
