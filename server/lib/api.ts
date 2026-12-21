// Petit utilitaire commun aux routes : identifie l'utilisateur et transforme les erreurs en JSON.

import { NextResponse } from "next/server";
import { loadCtx, type Ctx } from "./orchestrator";
import { requireUser, Unauthorized } from "./session";

/**
 * Erreur montrable à l'utilisateur, avec son statut HTTP.
 * Soit un simple message (400 réglage invalide, 404, 429 limite), soit un corps JSON précis (402 abonnement requis).
 */
export class HttpError extends Error {
  readonly body: { error: string } & Record<string, unknown>;
  constructor(
    readonly status: number,
    messageOrBody: string | ({ error: string } & Record<string, unknown>),
  ) {
    const body = typeof messageOrBody === "string" ? { error: messageOrBody } : messageOrBody;
    super(body.error);
    this.body = body;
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
