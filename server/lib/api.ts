// Petit utilitaire commun aux routes : identifie l'utilisateur et transforme les erreurs en JSON.

import { NextResponse } from "next/server";
import { loadCtx, type Ctx } from "./orchestrator";
import { requireUser, Unauthorized } from "./session";

export function route<T>(handler: (ctx: Ctx, req: Request) => Promise<T>) {
  return async (req: Request) => {
    try {
      const ctx = await loadCtx(await requireUser());
      return NextResponse.json(await handler(ctx, req));
    } catch (err) {
      if (err instanceof Unauthorized) return NextResponse.json({ error: "non connecté" }, { status: 401 });
      console.error(err);
      return NextResponse.json({ error: (err as Error).message }, { status: 500 });
    }
  };
}
