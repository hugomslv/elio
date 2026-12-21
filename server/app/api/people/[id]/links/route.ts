// Liens / inspi d'une fiche (ELIO-27) : liste et ajout (l'aperçu est lu par le serveur).

import { HttpError, route } from "@/lib/api";
import { linkInput, readBody, uuidSegments } from "@/lib/peopleMedia-core";
import { addLink, BadLink, listLinks } from "@/lib/peopleMedia";

const NOT_FOUND = "personne introuvable";

export const GET = route(async (ctx, req) => {
  const [personId] = uuidSegments(req);
  const links = personId && (await listLinks(ctx, personId));
  if (!links) throw new HttpError(404, NOT_FOUND);
  return links;
});

/** { url, note? } */
export const POST = route(async (ctx, req) => {
  const [personId] = uuidSegments(req);
  const body = await readBody(req, linkInput);
  if (!body) throw new HttpError(400, "lien invalide");
  try {
    const link = personId && (await addLink(ctx, personId, body));
    if (!link) throw new HttpError(404, NOT_FOUND);
    return link;
  } catch (err) {
    if (err instanceof BadLink) throw new HttpError(400, err.message);
    throw err;
  }
});
