import Link from "next/link";
import { db, unwrap, type Person } from "@/lib/db";
import { withRelation } from "@/lib/relation";
import { birthdayLabel } from "@/lib/tableau-dates";
import { todayLocal, userTimeZone } from "@/lib/time";
import { tableauCtx } from "../../_components/ctx";

/** Les personnes, par ordre alphabétique : la même liste que GET /api/people. */
export default async function People() {
  const ctx = await tableauCtx();
  const today = todayLocal(Date.now(), userTimeZone(ctx.profile.timezone));
  const people = unwrap<Person[]>(await db().from("people").select("*").eq("owner", ctx.userId).order("name")).map(withRelation);

  return (
    <>
      <header className="tb-head">
        <p className="tb-eyebrow">
          {people.length} fiche{people.length > 1 ? "s" : ""}
        </p>
        <h1>Personnes</h1>
      </header>
      {people.length === 0 ? (
        <p className="glass tb-card tb-empty">Parle de quelqu&apos;un à Elio (« Maya adore le thé matcha ») : sa fiche se crée toute seule.</p>
      ) : (
        <ul className="tb-people">
          {people.map((p) => {
            const birthday = birthdayLabel(p.birthday, today);
            return (
              <li key={p.id}>
                <Link href={`/tableau/personnes/${p.id}`} className="glass tb-person">
                  <span className="tb-avatar" aria-hidden>
                    {p.name.trim()[0]?.toUpperCase()}
                  </span>
                  <span className="tb-row-text">
                    <strong>{p.name}</strong>
                    <small>{[p.relationToMe ?? p.grp, birthday].filter(Boolean).join(" · ") || "Fiche"}</small>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
