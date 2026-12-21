// Vérifie les variables d'environnement du serveur et dit en français ce qui manque.
// Usage : npm run check-env (lit .env.local s'il existe, sinon l'environnement courant).
// N'affiche jamais une valeur : seulement des noms de variables et où les trouver.

import { checkEnv, formatReport } from "../lib/envCheck.ts";

const report = checkEnv(process.env);
console.log(formatReport(report));
process.exitCode = report.ok ? 0 : 1;
