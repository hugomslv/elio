import { HttpError, route } from "@/lib/api";
import { getPerson, idFromUrl } from "@/lib/notes";

/** La fiche, les notes qui la mentionnent et les personnes liées. */
export const GET = route(async (ctx, req) => {
  const id = idFromUrl(req);
  const person = id && (await getPerson(ctx, id));
  if (!person) throw new HttpError(404, "personne introuvable");
  return person;
});
