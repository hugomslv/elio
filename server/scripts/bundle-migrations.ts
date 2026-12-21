// Concatène server/supabase/migrations/*.sql dans l'ordre en un seul fichier, à coller d'un coup
// dans l'éditeur SQL de Supabase. Usage : npm run migrations:bundle (écrit) ou --check (CI : à jour ?).

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { bundleMigrations } from "../lib/migrationsBundle.ts";

const root = path.resolve(import.meta.dirname, "..", "supabase");
const dir = path.join(root, "migrations");
const out = path.join(root, "all_migrations.sql");

const files = readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .map((name) => ({ name, sql: readFileSync(path.join(dir, name), "utf8") }));
const bundle = bundleMigrations(files);

if (process.argv.includes("--check")) {
  let current = "";
  try {
    current = readFileSync(out, "utf8");
  } catch {
    // absent : traité comme périmé
  }
  if (current !== bundle) {
    console.error("supabase/all_migrations.sql n'est pas à jour : lance `npm run migrations:bundle` dans server/ et commite le résultat.");
    process.exitCode = 1;
  } else {
    console.log(`supabase/all_migrations.sql est à jour (${files.length} migrations).`);
  }
} else {
  writeFileSync(out, bundle);
  console.log(`supabase/all_migrations.sql écrit (${files.length} migrations).`);
}
