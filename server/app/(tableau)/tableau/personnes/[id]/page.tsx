import Link from "next/link";
import { notFound } from "next/navigation";
import { getPerson } from "@/lib/notes";
import { listLinks } from "@/lib/peopleMedia";
import { isUuid } from "@/lib/peopleMedia-core";
import { withRelation } from "@/lib/relation";
import { birthdayLabel } from "@/lib/tableau-dates";
import { plainExcerpt } from "@/lib/tableau-markdown";
import { todayLocal, userTimeZone } from "@/lib/time";
import { tableauCtx } from "../../../_components/ctx";

function Chips({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <section className="glass tb-card">
      <h2>{title}</h2>
      <ul className="tb-chips">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

/** Fiche d'une personne (mêmes données que GET /api/people/[id] et ses liens) : anniversaire, notes, liens. */
export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const ctx = await tableauCtx();
  const [person, links] = await Promise.all([getPerson(ctx, id), listLinks(ctx, id)]);
  if (!person) notFound();
  const p = withRelation(person);
  const birthday = birthdayLabel(p.birthday, todayLocal(Date.now(), userTimeZone(ctx.profile.timezone)));

  return (
    <>
      <header className="tb-head tb-head-person">
        <Link href="/tableau/personnes" className="tb-back" aria-label="Retour aux personnes">
          ←
        </Link>
        <span className="tb-avatar tb-avatar-lg" aria-hidden>
          {p.name.trim()[0]?.toUpperCase()}
        </span>
        <div>
          <p className="tb-eyebrow">{p.relationToMe ?? p.grp ?? "Fiche"}</p>
          <h1>{p.name}</h1>
        </div>
      </header>

      <div className="tb-grid">
        <section className="glass tb-card">
          <h2>Anniversaire</h2>
          <p className={birthday ? "tb-big" : "tb-empty"}>{birthday ?? "Pas encore connu. Dis-le à Elio."}</p>
        </section>
        <Chips title="Ce que tu sais" items={p.facts} />
        <Chips title="Centres d'intérêt" items={p.interests} />
        <Chips title="Idées de cadeaux" items={p.gift_ideas} />

        {p.related.length > 0 && (
          <section className="glass tb-card">
            <h2>Entourage</h2>
            <ul className="tb-list">
              {p.related.map((r) => (
                <li key={r.id}>
                  <Link href={`/tableau/personnes/${r.id}`} className="tb-link-row">
                    <strong>{r.name}</strong>
                    <small>{r.type}</small>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="glass tb-card">
          <h2>Notes</h2>
          {p.notes.length === 0 ? (
            <p className="tb-empty">Aucune note ne parle de {p.name} pour l&apos;instant.</p>
          ) : (
            <ul className="tb-list">
              {p.notes.map((n) => (
                <li key={n.id}>
                  <Link href={`/tableau/notes/${n.id}`} className="tb-link-row">
                    <strong>{n.displayTitle}</strong>
                    <small>{plainExcerpt(n.text) || "Note vide"}</small>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {links && links.length > 0 && (
          <section className="glass tb-card">
            <h2>Liens</h2>
            <ul className="tb-list">
              {links.map((l) => (
                <li key={l.id}>
                  <a href={l.url} target="_blank" rel="noopener noreferrer" className="tb-link-row">
                    <strong>{l.title ?? l.url}</strong>
                    <small>{[l.siteName, l.note].filter(Boolean).join(" · ") || new URL(l.url).hostname}</small>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
