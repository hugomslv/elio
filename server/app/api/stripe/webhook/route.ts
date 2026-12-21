import { NextResponse } from "next/server";
import { HttpError } from "@/lib/api";
import { handleEvent, verifyEvent } from "@/lib/billing";

/** Webhook Stripe : public (exclu de l'auth dans proxy.ts), authentifié par la signature. */
export async function POST(req: Request) {
  try {
    const event = verifyEvent(await req.text(), req.headers.get("stripe-signature"));
    return NextResponse.json({ received: true, result: await handleEvent(event) });
  } catch (err) {
    if (err instanceof HttpError) return NextResponse.json(err.body, { status: err.status });
    console.error("stripe webhook", err);
    // 500 : Stripe réessaiera plus tard.
    return NextResponse.json({ error: "traitement impossible" }, { status: 500 });
  }
}
