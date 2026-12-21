import { HttpError, route } from "@/lib/api";
import { getPerson, idFromUrl } from "@/lib/notes";
import { ideasInput, readBody } from "@/lib/peopleMedia-core";
import { setIdeas } from "@/lib/peopleMedia";

/** La fiche, les notes qui la mentionnent et les personnes liées. */
export const GET = route(async (ctx, req) => {
  const id = idFromUrl(req);
  const person = id && (await getPerson(ctx, id));
  if (!person) throw new HttpError(404, "personne introuvable");
  return person;
});

/** Remplace la liste d'idées libres de la fiche : { ideas: string[] } (ELIO-27). */
export const PATCH = route(async (ctx, req) => {
  const id = idFromUrl(req);
  const body = await readBody(req, ideasInput);
  if (!body) throw new HttpError(400, "liste d'idées invalide");
  const ideas = id && (await setIdeas(ctx, id, body.ideas));
  if (!ideas) throw new HttpError(404, "personne introuvable");
  return { gift_ideas: ideas };
});
