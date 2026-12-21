import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bundleMigrations } from "@/lib/migrationsBundle";

describe("bundleMigrations", () => {
  it("met les migrations dans l'ordre de leur numéro, quel que soit l'ordre reçu", () => {
    const out = bundleMigrations([
      { name: "010_b.sql", sql: "select 10;" },
      { name: "002_a.sql", sql: "select 2;\n\n" },
      { name: "001_init.sql", sql: "select 1;" },
    ]);
    expect(out.indexOf("select 1;")).toBeLessThan(out.indexOf("select 2;"));
    expect(out.indexOf("select 2;")).toBeLessThan(out.indexOf("select 10;"));
    expect(out).toContain("-- ===== 002_a.sql =====");
    expect(out).toContain("Contenu : 001_init.sql, 002_a.sql, 010_b.sql");
  });

  it("refuse deux fichiers du même nom", () => {
    expect(() => bundleMigrations([{ name: "001.sql", sql: "" }, { name: "001.sql", sql: "" }])).toThrow();
  });

  it("supabase/all_migrations.sql est à jour (sinon : npm run migrations:bundle)", () => {
    const dir = new URL("../supabase/migrations/", import.meta.url);
    const files = readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .map((name) => ({ name, sql: readFileSync(new URL(name, dir), "utf8") }));
    const current = readFileSync(new URL("../supabase/all_migrations.sql", import.meta.url), "utf8");
    expect(current).toBe(bundleMigrations(files));
  });
});
