import Link from "next/link";
import { todayPlan } from "@/lib/routines";
import { dayLabel } from "@/lib/tableau-dates";
import { msToLocal, userTimeZone } from "@/lib/time";
import { TaskCheck } from "../_components/TaskCheck";
import { tableauCtx } from "../_components/ctx";

/** Bonjour / Bon après-midi / Bonsoir selon l'heure locale. */
function greeting(time: string): string {
  const hour = Number(time.slice(0, 2));
  return hour < 12 ? "Bonjour" : hour < 18 ? "Bon après-midi" : "Bonsoir";
}

const duration = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60}` : ""}`);

/** Aujourd'hui : la journée (mêmes données que GET /api/tasks), tâches à cocher, et ce qui reste à placer. */
export default async function Today() {
  const ctx = await tableauCtx();
  const plan = await todayPlan(ctx);
  const now = msToLocal(Date.now(), userTimeZone(ctx.profile.timezone)).time;
  const done = plan.tasks.filter((t) => t.done).length;
  const items = [
    ...plan.events.map((e, i) => ({ key: `e${i}`, time: e.time, kind: "event" as const, event: e })),
    ...plan.tasks.map((t) => ({ key: t.id, time: t.time, kind: "task" as const, task: t })),
  ].sort((a, b) => a.time.localeCompare(b.time));
  const name = ctx.profile.first_name?.trim();

  return (
    <>
      <header className="tb-head">
        <p className="tb-eyebrow">
          {greeting(now)}
          {name ? ` ${name}` : ""}
        </p>
        <h1>{dayLabel(plan.date, true)}</h1>
      </header>

      <div className="tb-grid tb-grid-today">
        <section className="glass tb-card">
          <div className="tb-card-head">
            <h2>Ta journée</h2>
            <span className="tb-mono tb-cyan" title="Tâches faites">
              {done} / {plan.tasks.length}
            </span>
          </div>
          <div className="tb-progress" aria-hidden>
            <span style={{ width: `${plan.tasks.length ? (done / plan.tasks.length) * 100 : 0}%` }} />
          </div>
          {plan.schoolUnavailable && <p className="tb-warn">HyperPlanning ne répond pas : tes cours manquent peut-être.</p>}
          {items.length === 0 ? (
            <p className="tb-empty">Rien de prévu aujourd&apos;hui. Dis à Elio ce que tu as à faire, il te trouve un créneau.</p>
          ) : (
            <ul className="tb-list">
              {items.map((item) =>
                item.kind === "event" ? (
                  <li key={item.key} className="tb-row">
                    <span className="tb-mono tb-time">{item.time}</span>
                    <span className={`tb-bar ${item.event.kind === "school" ? "tb-bar-school" : "tb-bar-event"}`} aria-hidden />
                    <span className="tb-row-text">
                      <strong>{item.event.title}</strong>
                      <small>
                        {item.event.kind === "school" ? "Cours" : "Rendez-vous"} · jusqu&apos;à {item.event.end}
                      </small>
                    </span>
                  </li>
                ) : (
                  <li key={item.key} className={`tb-row${item.task.done ? " is-done" : ""}`}>
                    <span className="tb-mono tb-time">{item.time}</span>
                    <span className="tb-bar tb-bar-task" aria-hidden />
                    <span className="tb-row-text">
                      <strong>{item.task.title}</strong>
                      <small>Tâche · {duration(item.task.durationMin)}</small>
                    </span>
                    <TaskCheck key={`${item.task.id}:${item.task.done}`} id={item.task.id} title={item.task.title} done={item.task.done} />
                  </li>
                ),
              )}
            </ul>
          )}
        </section>

        {plan.toPlace.length > 0 && (
          <section className="glass tb-card">
            <div className="tb-card-head">
              <h2>À placer</h2>
              <span className="tb-mono tb-muted">{plan.toPlace.length}</span>
            </div>
            <p className="tb-empty">Sans créneau pour l&apos;instant. Place-les depuis l&apos;app ou demande à Elio.</p>
            <ul className="tb-list">
              {plan.toPlace.map((t) => (
                <li key={t.id} className="tb-row">
                  <span className="tb-mono tb-time">{t.deadline ? dayLabel(t.deadline) : "—"}</span>
                  <span className="tb-bar tb-bar-event" aria-hidden />
                  <span className="tb-row-text">
                    <strong>{t.title}</strong>
                    <small>{t.deadline ? "Date limite" : "Sans date limite"} · {duration(t.durationMin)}</small>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <p className="tb-foot">
        <Link href="/tableau/agenda">Voir la semaine →</Link>
      </p>
    </>
  );
}
