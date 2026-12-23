import { graph } from "@/lib/notes";
import { layoutGraph } from "@/lib/tableau-graph";
import { NoteTabs } from "../../../_components/NoteTabs";
import { tableauCtx } from "../../../_components/ctx";

/** Jusqu'à ce nombre de nœuds, tous les noms sont écrits ; au-delà, seulement ceux des nœuds les plus reliés. */
const ALL_LABELS_UNDER = 60;

/** Le graphe des notes et des personnes (mêmes données que GET /api/graph), dessiné côté serveur en SVG. */
export default async function GraphPage() {
  const ctx = await tableauCtx();
  const data = await graph(ctx);
  const layout = layoutGraph(data);
  const notes = data.nodes.filter((n) => n.type === "note").length;
  const showLabel = (weight: number) => layout.nodes.length <= ALL_LABELS_UNDER || weight >= 3;

  return (
    <>
      <header className="tb-head tb-head-row">
        <div>
          <p className="tb-eyebrow">
            {notes} note{notes > 1 ? "s" : ""} · {data.nodes.length - notes} personne{data.nodes.length - notes > 1 ? "s" : ""} · {data.edges.length} lien
            {data.edges.length > 1 ? "s" : ""}
          </p>
          <h1>Graphe</h1>
        </div>
        <NoteTabs current="graphe" />
      </header>

      <section className="glass tb-card tb-graph">
        {layout.nodes.length === 0 ? (
          <p className="tb-empty">Le graphe se dessine dès que tes notes citent des personnes ou d&apos;autres notes avec [[...]].</p>
        ) : (
          <svg viewBox={`0 0 ${layout.width} ${layout.height}`} role="img" aria-label="Graphe des notes et des personnes">
            {layout.edges.map((e) => (
              <line key={`${e.kind}:${e.from}:${e.to}`} x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} className={`tb-edge tb-edge-${e.kind}`} />
            ))}
            {layout.nodes.map((n) => (
              <a key={n.id} href={n.type === "person" ? `/tableau/personnes/${n.id}` : `/tableau/notes/${n.id}`} className={`tb-node tb-node-${n.type}`}>
                <title>{n.label}</title>
                <circle cx={n.x} cy={n.y} r={n.r} />
                {showLabel(n.weight) && (
                  <text x={n.x} y={n.y + n.r + 13} textAnchor="middle">
                    {n.label.length > 24 ? `${n.label.slice(0, 23)}…` : n.label}
                  </text>
                )}
              </a>
            ))}
          </svg>
        )}
      </section>
      <p className="tb-legend">
        <span className="tb-dot tb-dot-person" /> Personnes <span className="tb-dot tb-dot-task" /> Notes · un clic ouvre la fiche ou la note
      </p>
    </>
  );
}
