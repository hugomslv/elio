// État public du serveur : répond sans compte, ne touche pas à la base, ne montre aucune valeur.
// Sert à vérifier un déploiement (Vercel, app mobile) : { ok, version, config: { supabase: true, ... } }.

import { NextResponse } from "next/server";
import { checkEnv, configFlags } from "@/lib/envCheck";
import pkg from "@/package.json";

// Lu à chaque requête : les variables peuvent changer sans nouveau build.
export const dynamic = "force-dynamic";

export function GET() {
  const report = checkEnv(process.env);
  return NextResponse.json(
    { ok: report.ok, version: pkg.version, config: configFlags(report) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
