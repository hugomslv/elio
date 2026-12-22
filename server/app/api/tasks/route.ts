import { route } from "@/lib/api";
import { db, unwrap } from "@/lib/db";
import { todayPlan } from "@/lib/routines";
import { loadStreak, recordLateDone } from "@/lib/streak";

export const GET = route((ctx) => todayPlan(ctx));

/** Cocher ou décocher une tâche. Renvoie la série à jour (ELIO-42), ou null si elle n'a pas pu être lue. */
export const POST = route(async (ctx, req) => {
  const { id, done } = (await req.json()) as { id: string; done: boolean };
  const [task] = unwrap<{ scheduled_start: string | null }[]>(
    await db()
      .from("tasks")
      .update({ status: done ? "done" : "todo", done_at: done ? new Date().toISOString() : null })
      .eq("id", id)
      .eq("owner", ctx.userId)
      .select(),
  );
  if (done && task) await recordLateDone(ctx, task.scheduled_start);
  const streak = await loadStreak(ctx).catch((err: Error) => {
    console.error("streak failed", ctx.userId, err.message);
    return null; // la tâche est bien enregistrée : la série se relira plus tard
  });
  return { ok: true, streak };
});
