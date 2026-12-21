import { defineConfig } from "vitest/config";

// Tests de la logique pure uniquement (aucun module React Native n'est chargé).
export default defineConfig({
  test: { include: ["tests/**/*.test.ts"], environment: "node" },
});
