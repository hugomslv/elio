import { LEGAL, LEGAL_HINTS, type LegalField } from "@/lib/legal";

/** Information de l'éditeur (lib/legal.ts), ou « [À compléter] » bien visible tant qu'elle est vide. */
export function Info({ k }: { k: LegalField }) {
  const value = LEGAL[k].trim();
  if (!value) return <mark className="todo">[À compléter : {LEGAL_HINTS[k]}]</mark>;
  return k === "email" ? <a href={`mailto:${value}`}>{value}</a> : <>{value}</>;
}
