// Tableau de bord web (ELIO-32) : place le graphe des notes dans un SVG, sans bibliothèque.
// Disposition par forces (Fruchterman-Reingold), déterministe : même graphe, même dessin. Testé dans tests/tableau.test.ts.

import type { Graph, GraphEdge, GraphNode } from "./links";

export type PlacedNode = GraphNode & { x: number; y: number; r: number };
export type PlacedEdge = GraphEdge & { x1: number; y1: number; x2: number; y2: number };
export type GraphLayout = { width: number; height: number; nodes: PlacedNode[]; edges: PlacedEdge[] };

export type LayoutOptions = { width?: number; height?: number; iterations?: number };

/** Au-delà, le calcul (quadratique) et le dessin deviennent illisibles : on garde les nœuds les plus reliés. */
export const MAX_GRAPH_NODES = 400;
const MARGIN = 40;
const GRAVITY = 1.2;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** Rayon d'un point : plus il a de liens, plus il est gros (plafonné). */
export const nodeRadius = (weight: number) => 4 + Math.min(weight, 10) * 0.9;

/** Garde au plus `max` nœuds (les plus reliés d'abord) et les arêtes entre eux. */
export function trimGraph(graph: Graph, max = MAX_GRAPH_NODES): Graph {
  if (graph.nodes.length <= max) return graph;
  const kept = [...graph.nodes].sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id)).slice(0, max);
  const ids = new Set(kept.map((n) => n.id));
  return { nodes: kept, edges: graph.edges.filter((e) => ids.has(e.from) && ids.has(e.to)) };
}

export function layoutGraph(input: Graph, { width = 960, height = 640, iterations = 200 }: LayoutOptions = {}): GraphLayout {
  const graph = trimGraph(input);
  const n = graph.nodes.length;
  const cx = width / 2;
  const cy = height / 2;
  const index = new Map(graph.nodes.map((node, i) => [node.id, i]));
  // Départ en spirale (tournesol) : réparti et reproductible, sans hasard.
  const spread = Math.min(width, height) / 2 - MARGIN;
  const pos = graph.nodes.map((_, i) => {
    const rho = spread * Math.sqrt(i / Math.max(n, 1));
    return { x: cx + rho * Math.cos(i * GOLDEN_ANGLE), y: cy + rho * Math.sin(i * GOLDEN_ANGLE) };
  });
  const links = graph.edges.map((e) => [index.get(e.from)!, index.get(e.to)!] as const);
  const k = Math.sqrt(((width - 2 * MARGIN) * (height - 2 * MARGIN)) / Math.max(n, 1)) * 0.55;

  let temperature = width / 10;
  const cooling = temperature / (iterations + 1);
  for (let it = 0; it < iterations && n > 1; it++) {
    const disp = pos.map(() => ({ x: 0, y: 0 }));
    for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) {
        const dx = pos[a].x - pos[b].x;
        const dy = pos[a].y - pos[b].y;
        const dist = Math.max(Math.hypot(dx, dy), 0.01);
        const force = (k * k) / dist;
        disp[a].x += (dx / dist) * force;
        disp[a].y += (dy / dist) * force;
        disp[b].x -= (dx / dist) * force;
        disp[b].y -= (dy / dist) * force;
      }
    }
    for (const [a, b] of links) {
      const dx = pos[a].x - pos[b].x;
      const dy = pos[a].y - pos[b].y;
      const dist = Math.max(Math.hypot(dx, dy), 0.01);
      const force = (dist * dist) / k;
      disp[a].x -= (dx / dist) * force;
      disp[a].y -= (dy / dist) * force;
      disp[b].x += (dx / dist) * force;
      disp[b].y += (dy / dist) * force;
    }
    for (let i = 0; i < n; i++) {
      // Légère gravité vers le centre : les îlots isolés ne partent pas aux bords.
      disp[i].x += (cx - pos[i].x) * GRAVITY;
      disp[i].y += (cy - pos[i].y) * GRAVITY;
      const len = Math.max(Math.hypot(disp[i].x, disp[i].y), 0.01);
      const step = Math.min(len, temperature);
      pos[i].x = clamp(pos[i].x + (disp[i].x / len) * step, MARGIN, width - MARGIN);
      pos[i].y = clamp(pos[i].y + (disp[i].y / len) * step, MARGIN, height - MARGIN);
    }
    temperature -= cooling;
  }

  const nodes = graph.nodes.map((node, i) => ({ ...node, x: round(pos[i].x), y: round(pos[i].y), r: nodeRadius(node.weight) }));
  const edges = graph.edges.map((e) => {
    const a = nodes[index.get(e.from)!];
    const b = nodes[index.get(e.to)!];
    return { ...e, x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  });
  return { width, height, nodes, edges };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round = (v: number) => Math.round(v * 10) / 10;
