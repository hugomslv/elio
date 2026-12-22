// Libellé d'un lien entre deux fiches. Le serveur stocke la relation comme un complément de « <fiche> est ___ <nom> »
// (« sœur de », « en couple avec »). « Noah · sœur de » se lisait mal : on écrit « sœur de Noah ».

export type RelationParts = { before: string; name: string; after: string };

const LINKING = /\s+(de|d'|d’|avec|à)$/i;

/** Découpe la ligne : texte gris avant le nom, nom, texte gris après. */
export function relationParts(type: string | null | undefined, name: string): RelationParts {
  const t = (type ?? "").trim();
  if (!t) return { before: "", name, after: "" };
  const m = LINKING.exec(t);
  if (!m) return { before: "", name, after: ` · ${t}` };
  // « ami de Anna » → « ami d'Anna »
  if (m[1].toLowerCase() === "de" && /^[aeiouyhàâéèêëîïôöûüœ]/i.test(name)) {
    return { before: `${t.slice(0, m.index)} d’`, name, after: "" };
  }
  return { before: `${t} `, name, after: "" };
}

/** Le libellé complet, pour VoiceOver. */
export function relationLabel(type: string | null | undefined, name: string): string {
  const { before, name: n, after } = relationParts(type, name);
  return `${before}${n}${after}`;
}
