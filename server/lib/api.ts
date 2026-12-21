// Petit utilitaire commun aux routes : identifie l'utilisateur et transforme les erreurs en JSON.

import { NextResponse } from "next/server";
import { loadCtx, type Ctx } from "./orchestrator";
import { requireUser, Unauthorized } from "./session";

/** Erreur avec un statut HTTP et un corps JSON précis (ex. 402 abonnement requis). */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly body: { error: string } & Record<string, unknown>,
  ) {
    super(body.error);
  }
}

export function route<T>(handler: (ctx: Ctx, req: Request) => Promise<T>) {
  return async (req: Request) => {
    try {
      const ctx = await loadCtx(await requireUser());
      return NextResponse.json(await handler(ctx, req));
    } catch (err) {
      if (err instanceof HttpError) return NextResponse.json(err.body, { status: err.status });
      if (err instanceof Unauthorized) return NextResponse.json({ error: "non connecté" }, { status: 401 });
      console.error(err);
      return NextResponse.json({ error: (err as Error).message }, { status: 500 });
    }
  };
}
