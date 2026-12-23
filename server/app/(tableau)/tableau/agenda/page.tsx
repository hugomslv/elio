import Link from "next/link";
import { agenda } from "@/lib/agenda";
import { weekColumns, weekFromParam, weekRange } from "@/lib/tableau-dates";
import { addDays, todayLocal, userTimeZone } from "@/lib/time";
import { tableauCtx } from "../../_components/ctx";

/** Agenda de la semaine, du lundi au dimanche : les mêmes données que GET /api/agenda. `?semaine=AAAA-MM-JJ` change de semaine. */
export default async function Agenda({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await tableauCtx();
  const today = todayLocal(Date.now(), userTimeZone(ctx.profile.timezone));
  const start = weekFromParam((await searchParams).semaine, today);
  const { days } = await agenda(ctx, start, 7);
  const columns = weekColumns(days, today);
  const tasks = columns.reduce((n, c) => n + c.tasks, 0);
  const done = columns.reduce((n, c) => n + c.done, 0);

  return (
    <>
      <header className="tb-head tb-head-row">
        <div>
          <p className="tb-eyebrow">
            {tasks} tâche{tasks > 1 ? "s" : ""} · {done} faite{done > 1 ? "s" : ""}
          </p>
          <h1>{weekRange(start)}</h1>
        </div>
        <nav className="tb-pager" aria-label="Semaines">
          <Link href={`/tableau/agenda?semaine=${addDays(start, -7)}`} className="tb-pill" aria-label="Semaine précédente">
            ←
          </Link>
          <Link href="/tableau/agenda" className="tb-pill">
            Cette semaine
          </Link>
          <Link href={`/tableau/agenda?semaine=${addDays(start, 7)}`} className="tb-pill" aria-label="Semaine suivante">
            →
          </Link>
        </nav>
      </header>

      <div className="tb-week">
        {columns.map((col) => (
          <section key={col.date} className={`glass tb-day${col.isToday ? " is-today" : ""}`} aria-label={col.label}>
            <h2 className="tb-day-head">
              {col.label}
              {col.tasks > 0 && (
                <span className="tb-mono tb-muted">
                  {col.done}/{col.tasks}
                </span>
              )}
            </h2>
            {col.items.length === 0 ? (
              <p className="tb-day-empty">Libre</p>
            ) : (
              <ul className="tb-day-list">
                {col.items.map((item) => (
                  <li key={item.key} className={`tb-slot tb-slot-${item.tone}${item.done ? " is-done" : ""}`}>
                    <span className="tb-mono">
                      {item.time}
                      {item.end ? `–${item.end}` : ""}
                    </span>
                    <strong>{item.title}</strong>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      <p className="tb-legend">
        <span className="tb-dot tb-dot-task" /> Tâches <span className="tb-dot tb-dot-school" /> Cours <span className="tb-dot tb-dot-event" /> Rendez-vous
      </p>
    </>
  );
}
