import { route } from "@/lib/api";
import { db, unwrap, type Person } from "@/lib/db";
import { withRelation } from "@/lib/relation";

export const GET = route(async (ctx) =>
  unwrap<Person[]>(await db().from("people").select("*").eq("owner", ctx.userId).order("name")).map(withRelation),
);
