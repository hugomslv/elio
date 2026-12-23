import Link from "next/link";

/** Liste / Graphe, en tête des pages de notes. */
export function NoteTabs({ current }: { current: "liste" | "graphe" }) {
  return (
    <nav className="tb-tabs" aria-label="Vue des notes">
      <Link href="/tableau/notes" className="tb-pill" aria-current={current === "liste" ? "page" : undefined}>
        Liste
      </Link>
      <Link href="/tableau/notes/graphe" className="tb-pill" aria-current={current === "graphe" ? "page" : undefined}>
        Graphe
      </Link>
    </nav>
  );
}
