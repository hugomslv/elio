import { HttpError, route } from "@/lib/api";
import { getPerson, idFromUrl } from "@/lib/notes";
import { personPatchInput, readBody } from "@/lib/peopleMedia-core";
import { deletePerson, setIdeas, setRelation } from "@/lib/peopleMedia";
import { withRelation } from "@/lib/relation";

/** La fiche (avec relationToMe), les notes qui la mentionnent et les personnes liées. */
export const GET = route(async (ctx, req) => {
  const id = idFromUrl(req);
  const person = id && (await getPerson(ctx, id));
  if (!person) throw new HttpError(404, "personne introuvable");
  return withRelation(person);
});

/**
 * Modifie la fiche : { ideas: string[] } remplace les idées libres (ELIO-27) ; { relationToMe: string | null }
 * change ce que la personne est pour l'utilisateur (ELIO-49, vide ou null = effacer). L'un ou l'autre, ou les deux.
 */
export const PATCH = route(async (ctx, req) => {
  const id = idFromUrl(req);
  const body = await readBody(req, personPatchInput);
  if (!body) throw new HttpError(400, "modification invalide");
  if (!id) throw new HttpError(404, "personne introuvable");
  const out: { gift_ideas?: string[]; relationToMe?: string | null } = {};
  if (body.relationToMe !== undefined) {
    const saved = await setRelation(ctx, id, body.relationToMe);
    if (saved === undefined) throw new HttpError(404, "personne introuvable");
    out.relationToMe = saved;
  }
  if (body.ideas) {
    const ideas = await setIdeas(ctx, id, body.ideas);
    if (!ideas) throw new HttpError(404, "personne introuvable");
    out.gift_ideas = ideas;
  }
  return out;
});

/** Supprime la fiche avec ses photos (Storage compris), ses souvenirs et ses liens. Les notes qui la citent restent. */
export const DELETE = route(async (ctx, req) => {
  const id = idFromUrl(req);
  if (!id || !(await deletePerson(ctx, id))) throw new HttpError(404, "personne introuvable");
  return { ok: true };
});
