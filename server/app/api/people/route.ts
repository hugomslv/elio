import { route } from "@/lib/api";
import { db, unwrap } from "@/lib/db";

export const GET = route(async (ctx) =>
  unwrap(await db().from("people").select("*").eq("owner", ctx.userId).order("name")),
);
