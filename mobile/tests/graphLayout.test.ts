import { describe, expect, it } from "vitest";
import {
  fitTransform,
  graphBounds,
  hitTest,
  layoutGraph,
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
  it("personnes plus grosses que les notes, grossit avec les liens, plafonné", () => {
    expect(nodeRadius({ type: "person", weight: 0 })).toBeGreaterThan(nodeRadius({ type: "note", weight: 12 }));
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
