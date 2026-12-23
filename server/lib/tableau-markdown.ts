// Tableau de bord web (ELIO-32) : rendu d'une note markdown, avec ses liens [[...]] cliquables.
// Logique pure : on découpe le texte en blocs et en morceaux, le composant React n'a plus qu'à les afficher
// (aucun HTML brut, donc rien à échapper). Testé dans tests/tableau.test.ts.

import { resolveTarget, type NoteLite, type PersonLite } from "./links";

export type Inline =
  | { type: "text"; text: string }
  | { type: "strong" | "em"; children: Inline[] }
  | { type: "code"; text: string }
  /** href null : la cible n'existe pas (encore). */
  | { type: "wiki"; label: string; href: string | null }
  | { type: "url"; label: string; href: string };

export type Block =
  | { type: "heading"; level: 1 | 2 | 3; inline: Inline[] }
  | { type: "paragraph"; lines: Inline[][] }
  | { type: "list"; ordered: boolean; items: { checked: boolean | null; inline: Inline[] }[] }
  | { type: "quote"; lines: Inline[][] }
  | { type: "code"; text: string };

/** Trouve l'adresse d'une cible [[...]] dans le tableau, ou null. */
export type WikiResolver = (target: string) => string | null;

/** Résolution identique à celle des liens enregistrés (lib/links.ts) : personne d'abord, puis note. */
export function tableauResolver(people: PersonLite[], notes: NoteLite[]): WikiResolver {
  return (target) => {
    const ref = resolveTarget(target, people, notes);
    if (!ref) return null;
    return ref.type === "person" ? `/tableau/personnes/${ref.id}` : `/tableau/notes/${ref.id}`;
  };
}

// Dans l'ordre : [[lien]], [texte](https://…), **gras**, `code`, *italique* ou _italique_, adresse nue.
const INLINE = /\[\[([^[\]\n]+?)\]\]|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|\*\*(.+?)\*\*|`([^`\n]+)`|\*([^*\n]+)\*|(?<![\p{L}\p{N}])_([^_\n]+)_(?![\p{L}\p{N}])|(https?:\/\/[^\s<>]*[^\s<>.,;:!?)"'])/gu;

/** Découpe une ligne en morceaux : texte, gras, italique, code, liens. */
export function parseInline(text: string, resolve: WikiResolver): Inline[] {
  const out: Inline[] = [];
  const pushText = (t: string) => {
    if (!t) return;
    const last = out.at(-1);
    if (last?.type === "text") last.text += t;
    else out.push({ type: "text", text: t });
  };
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    pushText(text.slice(at, m.index));
    at = m.index + m[0].length;
    const [, wiki, mdLabel, mdHref, strong, code, star, underscore, bare] = m;
    if (wiki !== undefined) {
      const [rawTarget, ...alias] = wiki.split("|");
      const target = rawTarget.split("#")[0].trim();
      const label = alias.join("|").trim() || rawTarget.trim();
      out.push({ type: "wiki", label, href: target ? resolve(target) : null });
    } else if (mdLabel !== undefined) out.push({ type: "url", label: mdLabel, href: mdHref });
    else if (strong !== undefined) out.push({ type: "strong", children: parseInline(strong, resolve) });
    else if (code !== undefined) out.push({ type: "code", text: code });
    else if (star !== undefined || underscore !== undefined) out.push({ type: "em", children: parseInline(star ?? underscore, resolve) });
    else out.push({ type: "url", label: bare, href: bare });
  }
  pushText(text.slice(at));
  return out;
}

const HEADING = /^(#{1,6})\s+(.*)$/;
const BULLET = /^\s*[-*+]\s+(?:\[( |x|X)\]\s+)?(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;
const QUOTE = /^>\s?(.*)$/;
const FENCE = /^```/;

/** Découpe une note en blocs : titres, paragraphes, listes (à puces, numérotées, à cocher), citations, code. */
export function parseMarkdown(text: string, resolve: WikiResolver): Block[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (FENCE.test(line)) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !FENCE.test(lines[i])) body.push(lines[i++]);
      i++; // la clôture (ou la fin du texte)
      blocks.push({ type: "code", text: body.join("\n") });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ type: "heading", level: Math.min(heading[1].length, 3) as 1 | 2 | 3, inline: parseInline(heading[2].trim(), resolve) });
      i++;
      continue;
    }
    const ordered = NUMBERED.test(line);
    if (ordered || BULLET.test(line)) {
      const items: { checked: boolean | null; inline: Inline[] }[] = [];
      for (; i < lines.length; i++) {
        const b = ordered ? null : BULLET.exec(lines[i]);
        const n = ordered ? NUMBERED.exec(lines[i]) : null;
        if (b) items.push({ checked: b[1] === undefined ? null : b[1] !== " ", inline: parseInline(b[2], resolve) });
        else if (n) items.push({ checked: null, inline: parseInline(n[1], resolve) });
        else break;
      }
      blocks.push({ type: "list", ordered, items });
      continue;
    }
    if (QUOTE.test(line)) {
      const quoted: Inline[][] = [];
      for (; i < lines.length && QUOTE.test(lines[i]); i++) quoted.push(parseInline(QUOTE.exec(lines[i])![1], resolve));
      blocks.push({ type: "quote", lines: quoted });
      continue;
    }
    const para: Inline[][] = [];
    for (; i < lines.length; i++) {
      const l = lines[i];
      if (!l.trim() || FENCE.test(l) || HEADING.test(l) || BULLET.test(l) || NUMBERED.test(l) || QUOTE.test(l)) break;
      para.push(parseInline(l, resolve));
    }
    blocks.push({ type: "paragraph", lines: para });
  }
  return blocks;
}

/** Aperçu en texte simple d'une note, pour les listes : sans markdown, [[Cible|alias]] devient « alias ». */
export function plainExcerpt(text: string, max = 160): string {
  const plain = text
    .replace(/\[\[([^[\]|\n]+)\|([^[\]\n]+)\]\]/g, "$2")
    .replace(/\[\[([^[\]\n]+)\]\]/g, "$1")
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1")
    .replace(/^\s*(#{1,6}|>|[-*+](\s+\[[ xX]\])?|\d+[.)])\s+/gm, "")
    .replace(/```|\*\*|[*`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const chars = [...plain];
  return chars.length > max ? `${chars.slice(0, max - 1).join("").trimEnd()}…` : plain;
}
