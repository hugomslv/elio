import { route } from "@/lib/api";
import { getPerson, idFromUrl } from "@/lib/notes";

/** La fiche, les notes qui la mentionnent et les personnes liées. */
export const GET = route(async (ctx, req) => {
  const person = await getPerson(ctx, idFromUrl(req));
  if (!person) throw new Error("personne introuvable");
  return person;
});
