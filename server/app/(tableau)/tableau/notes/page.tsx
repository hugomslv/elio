import Link from "next/link";
import { listNotes } from "@/lib/notes";
import { noteTitle } from "@/lib/links";
import { shortDate } from "@/lib/tableau-dates";
import { plainExcerpt } from "@/lib/tableau-markdown";
import { NoteTabs } from "../../_components/NoteTabs";
import { tableauCtx } from "../../_components/ctx";

/** Les notes, les plus récentes d'abord (même liste que GET /api/notes) ; `?q=` cherche dans le titre et le texte. */
export default async function Notes({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await tableauCtx();
  const raw = (await searchParams).q;
  const q = typeof raw === "string" ? raw.slice(0, 200) : "";
  const notes = await listNotes(ctx, q);

  return (
    <>
      <header className="tb-head tb-head-row">
        <div>
          <p className="tb-eyebrow">
            {notes.length} note{notes.length > 1 ? "s" : ""}
            {q ? ` pour « ${q} »` : ""}
          </p>
          <h1>Notes</h1>
        </div>
        <NoteTabs current="liste" />
      </header>

      <form className="glass tb-search" role="search">
        <input type="search" name="q" defaultValue={q} placeholder="Chercher dans les notes" aria-label="Chercher dans les notes" />
      </form>

      {notes.length === 0 ? (
        <p className="glass tb-card tb-empty">{q ? "Aucune note ne correspond." : "Pas encore de note. Dicte-en une à Elio, ou écris-la dans l'app."}</p>
      ) : (
        <ul className="tb-notes">
          {notes.map((n) => (
            <li key={n.id}>
              <Link href={`/tableau/notes/${n.id}`} className="glass tb-note">
                <strong>{noteTitle(n)}</strong>
                <p>{plainExcerpt(n.text) || "Note vide"}</p>
                <span className="tb-mono tb-muted">{shortDate(n.updated_at.slice(0, 10))}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
