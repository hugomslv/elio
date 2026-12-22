import { describe, expect, it } from "vitest";
import {
  fitTransform,
  graphBounds,
  hitTest,
  labelWidth,
  layoutGraph,
  layoutIterations,
  MAX_ZOOM,
  MIN_ZOOM,
  nodeRadius,
  seededRandom,
  zoomAt,
  type LayoutEdge,
  type LayoutNode,
} from "../lib/graphLayout";

const nodes: LayoutNode[] = [
  { id: "lea", type: "person", weight: 3 },
  { id: "tom", type: "person", weight: 1 },
  { id: "n1", type: "note", weight: 2 },
  { id: "n2", type: "note", weight: 1 },
  { id: "n3", type: "note", weight: 1 },
  { id: "seule", type: "note", weight: 0 },
];
const edges: LayoutEdge[] = [
  { from: "n1", to: "lea" },
  { from: "n2", to: "lea" },
  { from: "n3", to: "n1" },
  { from: "lea", to: "tom" },
];

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe("seededRandom", () => {
  it("donne la même suite pour la même graine, dans [0, 1[", () => {
    const a = seededRandom(7);
    const b = seededRandom(7);
    const xs = Array.from({ length: 20 }, () => a());
    expect(Array.from({ length: 20 }, () => b())).toEqual(xs);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(seededRandom(8)()).not.toBe(xs[0]);
  });
});

describe("nodeRadius", () => {
  it("personnes plus grosses que les notes à liens égaux, grossit avec les liens, plafonné", () => {
    expect(nodeRadius({ type: "person", weight: 3 })).toBeGreaterThan(nodeRadius({ type: "note", weight: 3 }));
    expect(nodeRadius({ type: "note", weight: 3 })).toBeGreaterThan(nodeRadius({ type: "note", weight: 0 }));
    expect(nodeRadius({ type: "note", weight: 100 })).toBe(nodeRadius({ type: "note", weight: 12 }));
  });
});

describe("layoutGraph", () => {
  it("est déterministe", () => {
    expect(layoutGraph(nodes, edges)).toEqual(layoutGraph(nodes, edges));
  });

  it("place chaque nœud à des coordonnées finies, centrées sur l'origine", () => {
    const pos = layoutGraph(nodes, edges);
    expect(pos.size).toBe(nodes.length);
    const all = [...pos.values()];
    expect(all.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    const cx = all.reduce((s, p) => s + p.x, 0) / all.length;
    expect(Math.abs(cx)).toBeLessThan(1e-6);
  });

  it("ne fait pas se chevaucher les nœuds", () => {
    const pos = layoutGraph(nodes, edges);
    for (const a of nodes)
      for (const b of nodes)
        if (a.id < b.id) expect(dist(pos.get(a.id)!, pos.get(b.id)!)).toBeGreaterThan(nodeRadius(a) + nodeRadius(b));
  });

  it("rapproche les nœuds reliés", () => {
    const pos = layoutGraph(nodes, edges);
    expect(dist(pos.get("n2")!, pos.get("lea")!)).toBeLessThan(dist(pos.get("n2")!, pos.get("seule")!));
  });

  it("garde les nœuds isolés près du reste (gravité)", () => {
    const pos = layoutGraph(nodes, edges);
    expect(dist(pos.get("seule")!, { x: 0, y: 0 })).toBeLessThan(400);
  });

  it("ignore les arêtes vers des nœuds inconnus et gère un graphe vide", () => {
    expect(layoutGraph([], []).size).toBe(0);
    const pos = layoutGraph(nodes.slice(0, 2), [{ from: "lea", to: "fantome" }]);
    expect(pos.size).toBe(2);
  });
});

describe("cadrage, zoom et toucher", () => {
  const pos = layoutGraph(nodes, edges);
  const b = graphBounds(nodes, pos);

  it("fitTransform fait tenir le graphe dans la vue", () => {
    const t = fitTransform(b, 390, 700, 40);
    expect(t.x + t.k * b.minX).toBeGreaterThanOrEqual(40 - 1e-6);
    expect(t.x + t.k * b.maxX).toBeLessThanOrEqual(350 + 1e-6);
    expect(t.y + t.k * b.minY).toBeGreaterThanOrEqual(0);
    expect(t.y + t.k * b.maxY).toBeLessThanOrEqual(700);
  });

  it("graphBounds garde les noms affichés dans le cadre", () => {
    const one: LayoutNode[] = [{ id: "a", type: "person", weight: 0 }];
    const at = new Map([["a", { x: 0, y: 0 }]]);
    const named = graphBounds(one, at, () => "Karim Benali");
    expect(named.maxX - named.minX).toBeCloseTo(labelWidth("Karim Benali"));
    expect(named.maxY).toBeGreaterThan(graphBounds(one, at).maxY);
    expect(graphBounds(one, at, () => null)).toEqual(graphBounds(one, at));
  });

  it("zoomAt garde fixe le point sous les doigts et borne le zoom", () => {
    const t = { x: 10, y: 20, k: 1 };
    const focal = { x: 200, y: 300 };
    const z = zoomAt(t, 2, focal);
    const g = { x: (focal.x - t.x) / t.k, y: (focal.y - t.y) / t.k };
    expect(z.x + z.k * g.x).toBeCloseTo(focal.x);
    expect(z.y + z.k * g.y).toBeCloseTo(focal.y);
    expect(zoomAt(t, 100, focal).k).toBe(MAX_ZOOM);
    expect(zoomAt(t, 0.001, focal).k).toBe(MIN_ZOOM);
  });

  it("hitTest trouve le nœud sous le doigt, ou rien", () => {
    const t = { x: 100, y: 100, k: 2 };
    const p = pos.get("lea")!;
    expect(hitTest(nodes, pos, t, { x: 100 + 2 * p.x + 3, y: 100 + 2 * p.y })).toBe("lea");
    expect(hitTest(nodes, pos, t, { x: 100000, y: 100000 })).toBeNull();
  });
});

describe("layoutIterations", () => {
  it("300 tours pour un petit graphe, moins quand il grossit, jamais moins de 30", () => {
    expect(layoutIterations(0)).toBe(300);
    expect(layoutIterations(50)).toBe(300);
    expect(layoutIterations(400)).toBeLessThan(100);
    expect(layoutIterations(2000)).toBe(30);
  });
  it("un gros graphe reste sans chevauchement avec le budget réduit", () => {
    const nodes = Array.from({ length: 500 }, (_, i) => ({ id: `n${i}`, type: (i % 6 ? "note" : "person") as "note" | "person", weight: i % 4 }));
    const edges = nodes.slice(1).map((n, i) => ({ from: n.id, to: nodes[Math.floor(i / 3)].id }));
    const pos = layoutGraph(nodes, edges);
    let overlaps = 0;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = pos.get(nodes[i].id)!;
        const b = pos.get(nodes[j].id)!;
        if (Math.hypot(a.x - b.x, a.y - b.y) < nodeRadius(nodes[i]) + nodeRadius(nodes[j])) overlaps++;
      }
    }
    expect(overlaps).toBe(0);
  });
});

describe("layoutGraph avec ancres", () => {
  it("rassemble chaque nœud près de l'ancre de son groupe", () => {
    const anchors = new Map([
      ["lea", { x: -200, y: 0 }],
      ["tom", { x: -200, y: 0 }],
      ["n1", { x: 200, y: 0 }],
      ["n2", { x: 200, y: 0 }],
    ]);
    const plain = layoutGraph(nodes, edges);
    const grouped = layoutGraph(nodes, edges, { anchors });
    const gap = (pos: Map<string, { x: number; y: number }>) => pos.get("n1")!.x - pos.get("lea")!.x;
    expect(gap(grouped)).toBeGreaterThan(gap(plain));
  });
});
