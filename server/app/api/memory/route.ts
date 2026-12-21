// GET /api/memory : la mémoire d'Elio en markdown (ELIO-29), pour l'utilisateur connecté.
//  - par défaut : { generatedAt, files: [{ path, content }] } ;
//  - ?format=zip : une archive à ouvrir comme coffre Obsidian ou à donner à une IA.

import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { userMemory } from "@/lib/memoryStore";
import { loadCtx } from "@/lib/orchestrator";
import { requireUser, Unauthorized } from "@/lib/session";
import { zip } from "@/lib/zip";

export const maxDuration = 30;

const asJson = route(async (ctx) => ({ generatedAt: new Date().toISOString(), files: await userMemory(ctx) }));

export async function GET(req: Request) {
  if (new URL(req.url).searchParams.get("format") !== "zip") return asJson(req);
  try {
    const ctx = await loadCtx(await requireUser());
    const now = new Date();
    const files = await userMemory(ctx, now.getTime());
    const archive = zip(files.map((f) => ({ path: `Elio/${f.path}`, content: f.content })), now);
    return new Response(archive.buffer as ArrayBuffer, {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="elio-memoire-${now.toISOString().slice(0, 10)}.zip"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    if (err instanceof Unauthorized) return NextResponse.json({ error: "non connecté" }, { status: 401 });
    console.error("memory zip", (err as Error).name);
    return NextResponse.json({ error: "La mémoire n'a pas pu être préparée." }, { status: 500 });
  }
}
