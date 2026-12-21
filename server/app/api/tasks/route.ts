import { route } from "@/lib/api";
import { db, unwrap } from "@/lib/db";
import { todayPlan } from "@/lib/routines";

export const GET = route((ctx) => todayPlan(ctx));

/** Cocher ou décocher une tâche. */
export const POST = route(async (ctx, req) => {
  const { id, done } = (await req.json()) as { id: string; done: boolean };
  unwrap(
    await db()
      .from("tasks")
      .update({ status: done ? "done" : "todo", done_at: done ? new Date().toISOString() : null })
      .eq("id", id)
      .eq("owner", ctx.userId)
      .select(),
  );
  return { ok: true };
});
