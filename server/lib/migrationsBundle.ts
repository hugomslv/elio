// Assemble les migrations SQL en un seul script, dans l'ordre de leur numéro (001, 002, ...).

export type Migration = { name: string; sql: string };

/** Trie par nom (les numéros sont sur 3 chiffres) et ajoute un en-tête par fichier. Déterministe : même entrée, même sortie. */
export function bundleMigrations(files: Migration[]): string {
  const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, "en"));
  const names = sorted.map((f) => f.name);
  if (new Set(names).size !== names.length) throw new Error("deux migrations portent le même nom");
  const header = [
    "-- Fichier généré par `npm run migrations:bundle` (server/scripts/bundle-migrations.ts) : ne pas modifier à la main.",
    "-- Toutes les migrations d'Elio dans l'ordre, pour un projet Supabase neuf :",
    "-- colle tout ce fichier dans Supabase > SQL Editor > New query, puis Run.",
    `-- Contenu : ${names.join(", ")}`,
    "",
  ].join("\n");
  const parts = sorted.map((f) => `-- ===== ${f.name} =====\n\n${f.sql.trim()}\n`);
  return `${header}\n${parts.join("\n")}`;
}
