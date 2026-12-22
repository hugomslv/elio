// Mise en avant des heures dans les phrases d'Elio (« J'ai décalé tes révisions à **20 h 30** »).

export type Run = { text: string; strong: boolean };

/** Heures écrites « 20 h 30 », « 18 h », « 18h » ou « 08:15 ». */
const TIME = /\b\d{1,2}(?:\s?h(?:\s?\d{2})?|:\d{2})(?![\p{L}\d])/gu;

/** Découpe un texte en morceaux, les heures à part pour les afficher en gras. */
export function splitTimes(text: string): Run[] {
  const runs: Run[] = [];
  let last = 0;
  for (const m of text.matchAll(TIME)) {
    if (m.index > last) runs.push({ text: text.slice(last, m.index), strong: false });
    runs.push({ text: m[0], strong: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) runs.push({ text: text.slice(last), strong: false });
  return runs;
}
