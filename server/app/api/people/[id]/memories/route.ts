// Souvenirs d'une fiche (ELIO-27) : liste et ajout.

import { HttpError, route } from "@/lib/api";
import { memoryInput, readBody, uuidSegments } from "@/lib/peopleMedia-core";
import { addMemory, listMemories } from "@/lib/peopleMedia";

const NOT_FOUND = "personne introuvable";

export const GET = route(async (ctx, req) => {
  const [personId] = uuidSegments(req);
  const memories = personId && (await listMemories(ctx, personId));
  if (!memories) throw new HttpError(404, NOT_FOUND);
  return memories;
});

/** { text, date? (AAAA-MM-JJ) } */
export const POST = route(async (ctx, req) => {
  const [personId] = uuidSegments(req);
  const body = await readBody(req, memoryInput);
  if (!body) throw new HttpError(400, "souvenir invalide : un texte (2000 caractères au plus) et une date AAAA-MM-JJ facultative");
  const memory = personId && (await addMemory(ctx, personId, body));
  if (!memory) throw new HttpError(404, NOT_FOUND);
  return memory;
});
