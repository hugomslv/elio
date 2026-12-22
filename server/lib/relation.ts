// « Ce que la personne est pour moi » (ELIO-49) : forme courte (« Sœur », « Ami de gym »), stockée dans
// people.relation_to_me (migration 018). Logique pure, testée dans tests/relation.test.ts.

import { z } from "zod";

/** Longueur maximale, comme la contrainte de la migration 018. */
export const MAX_RELATION = 40;

/** Code PostgREST d'une colonne absente du schéma : base sans la migration 018. */
export const MISSING_COLUMN = "PGRST204";

/**
 * Remet une relation en forme courte, sur une ligne : caractères invisibles retirés (contrôle, bidi), espaces
 * resserrés, sans « mon / ma / mes » devant ni ponctuation à la fin, majuscule initiale. null si vide ou trop longue
 * (on ne coupe pas un libellé au milieu). La valeur vient de Claude ou de la saisie : elle finit dans la mémoire.
 */
export function cleanRelation(raw: string | null | undefined): string | null {
  const text = (raw ?? "")
    .replace(/\p{Cf}/gu, "")
    .replace(/[\s\p{Cc}]+/gu, " ")
    .trim()
    .replace(/^(mon|ma|mes|my)\s+/i, "")
    .replace(/[\s.,;:!?]+$/, "");
  if (!text || text.length > MAX_RELATION) return null;
  return text.charAt(0).toLocaleUpperCase("fr") + text.slice(1);
}

/** Corps du PATCH d'une fiche : chaîne vide ou null efface la relation. */
export const relationInput = z
  .string()
  .max(MAX_RELATION * 2)
  .nullable()
  .transform((s, ctx) => {
    const clean = cleanRelation(s);
    if (s?.trim() && !clean) {
      ctx.addIssue({ code: "custom", message: `relation trop longue (${MAX_RELATION} caractères au plus)` });
      return z.NEVER;
    }
    return clean;
  });

/**
 * Une ligne de people telle que renvoyée aux apps : la colonne relation_to_me devient relationToMe
 * (null si inconnue ou si la base n'a pas encore la migration 018).
 */
export function withRelation<T extends { relation_to_me?: string | null }>(row: T): Omit<T, "relation_to_me"> & { relationToMe: string | null } {
  const { relation_to_me, ...rest } = row;
  return { ...rest, relationToMe: relation_to_me ?? null };
}
