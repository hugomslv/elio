import Link from "next/link";
import { notFound } from "next/navigation";
import { getNote, graph } from "@/lib/notes";
import { isUuid } from "@/lib/peopleMedia-core";
import { shortDate } from "@/lib/tableau-dates";
import { parseMarkdown, tableauResolver } from "@/lib/tableau-markdown";
import { Markdown } from "../../../_components/Markdown";
import { tableauCtx } from "../../../_components/ctx";

const hrefOf = (item: { type: "note" | "person"; id: string }) => (item.type === "person" ? `/tableau/personnes/${item.id}` : `/tableau/notes/${item.id}`);

/** Une note (même données que GET /api/notes/[id]) en markdown, ses [[liens]] cliquables et ses rétroliens. */
export default async function NotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const ctx = await tableauCtx();
  // Le graphe donne les noms de toutes les personnes et notes : de quoi résoudre les [[...]] comme à l'enregistrement.
  const [note, all] = await Promise.all([getNote(ctx, id), graph(ctx)]);
  if (!note) notFound();
  const resolve = tableauResolver(
    all.nodes.filter((n) => n.type === "person").map((n) => ({ id: n.id, name: n.label })),
    all.nodes.filter((n) => n.type === "note").map((n) => ({ id: n.id, title: n.label })),
  );

  return (
    <>
      <header className="tb-head tb-head-person">
        <Link href="/tableau/notes" className="tb-back" aria-label="Retour aux notes">
          ←
        </Link>
        <div>
          <p className="tb-eyebrow">
            Modifiée le {shortDate(note.updated_at.slice(0, 10))}
            {note.tags.length > 0 && ` · ${note.tags.map((t) => `#${t}`).join(" ")}`}
          </p>
          <h1>{note.displayTitle}</h1>
        </div>
      </header>

      <div className="tb-grid tb-grid-note">
        <article className="glass tb-card">
          {note.text.trim() ? <Markdown blocks={parseMarkdown(note.text, resolve)} /> : <p className="tb-empty">Note vide : un lien y mène, mais rien n&apos;est encore écrit.</p>}
        </article>
        <aside className="tb-stack">
          {[
            { title: "Rétroliens", items: note.backlinks, empty: "Aucune note ne pointe ici." },
            { title: "Liens", items: note.outgoing, empty: "Cette note ne pointe vers rien." },
          ].map((group) => (
            <section key={group.title} className="glass tb-card">
              <h2>{group.title}</h2>
              {group.items.length === 0 ? (
                <p className="tb-empty">{group.empty}</p>
              ) : (
                <ul className="tb-list">
                  {group.items.map((item) => (
                    <li key={`${item.type}:${item.id}`}>
                      <Link href={hrefOf(item)} className="tb-link-row">
                        <strong>{item.label}</strong>
                        <small>{item.type === "person" ? "Personne" : "Note"}</small>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </aside>
      </div>
    </>
  );
}
