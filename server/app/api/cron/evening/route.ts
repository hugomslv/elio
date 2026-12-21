import { NextResponse } from "next/server";
import { isCron } from "@/lib/session";
import { eveningRolloverAll } from "@/lib/routines";

export const maxDuration = 300;

export async function GET(req: Request) {
  if (!isCron(req)) return NextResponse.json({ error: "interdit" }, { status: 401 });
  return NextResponse.json(await eveningRolloverAll());
}
