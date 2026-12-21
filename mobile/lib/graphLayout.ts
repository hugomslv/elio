// Logique pure du graphe : disposition par simulation de forces, cadrage, zoom et toucher.
// Déterministe : même graphe et même graine → mêmes positions (testé dans tests/graphLayout.test.ts).

export type Point = { x: number; y: number };
/** Passage des coordonnées du graphe à l'écran : écran = k × graphe + (x, y). */
export type Transform = { x: number; y: number; k: number };

export type LayoutNode = { id: string; type: "note" | "person"; weight: number };
export type LayoutEdge = { from: string; to: string };

export const MIN_ZOOM = 0.3;
export const MAX_ZOOM = 4;

/** Rayon d'un nœud : les personnes sont des avatars, les notes de petits ronds ; les deux grossissent avec les liens. */
export function nodeRadius(node: Pick<LayoutNode, "type" | "weight">): number {
  const w = Math.min(Math.max(node.weight, 0), 12);
  return node.type === "person" ? 15 + w * 1.1 : 5 + w * 0.7;
}

/** Générateur pseudo-aléatoire à graine (mulberry32) : la disposition ne change pas d'une ouverture à l'autre. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** Budget de calcul de la simulation, en paires de nœuds comparées (la répulsion est en O(n²) par tour). */
const PAIR_BUDGET = 6_000_000;
const MAX_ITERATIONS = 300;
const MIN_ITERATIONS = 30;

/**
 * Nombre de tours de simulation pour n nœuds : 300 pour un petit graphe, moins quand il grossit,
 * pour que le calcul reste court sur un téléphone (il bloque le fil JavaScript).
 */
export function layoutIterations(n: number): number {
  const pairs = (n * (n - 1)) / 2;
  if (pairs <= 0) return MAX_ITERATIONS;
  return Math.round(Math.min(MAX_ITERATIONS, Math.max(MIN_ITERATIONS, PAIR_BUDGET / pairs)));
}

/**
 * Disposition par forces, écrite à la main :
 * - les nœuds se repoussent (plus fort pour les gros),
 * - les arêtes sont des ressorts dont la longueur tient compte des rayons,
 * - une gravité douce ramène tout vers le centre (les notes isolées ne s'enfuient pas),
 * - le pas diminue à chaque tour (refroidissement), puis une passe écarte les nœuds qui se chevauchent.
 * Positions centrées sur (0, 0).
 */
export function layoutGraph(
  nodes: LayoutNode[],
  edges: LayoutEdge[],
  { iterations = layoutIterations(nodes.length), seed = 42 }: { iterations?: number; seed?: number } = {},
): Map<string, Point> {
  const n = nodes.length;
  const rand = seededRandom(seed);
  const index = new Map(nodes.map((node, i) => [node.id, i]));
  const radii = nodes.map(nodeRadius);
  // Départ en spirale de tournesol, légèrement bruitée : bien réparti, sans symétrie parfaite.
  const xs = nodes.map((_, i) => 28 * Math.sqrt(i + 0.5) * Math.cos(i * GOLDEN_ANGLE) + (rand() - 0.5) * 8);
  const ys = nodes.map((_, i) => 28 * Math.sqrt(i + 0.5) * Math.sin(i * GOLDEN_ANGLE) + (rand() - 0.5) * 8);
  const springs = edges.flatMap((e) => {
    const a = index.get(e.from);
    const b = index.get(e.to);
    return a === undefined || b === undefined || a === b ? [] : [[a, b] as const];
  });

  for (let it = 0; it < iterations; it++) {
    const alpha = 1 - it / iterations;
    const fx = new Float64Array(n);
    const fy = new Float64Array(n);

    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = xs[i] - xs[j];
        let dy = ys[i] - ys[j];
        let d2 = dx * dx + dy * dy;
        if (d2 < 0.01) {
          // Deux nœuds au même endroit : on les sépare dans une direction tirée au sort.
          dx = rand() - 0.5;
          dy = rand() - 0.5;
          d2 = dx * dx + dy * dy;
        }
        const d = Math.sqrt(d2);
        const charge = 700 * (1 + (radii[i] + radii[j]) / 30);
        const f = charge / Math.max(d2, 25);
        fx[i] += (dx / d) * f;
        fy[i] += (dy / d) * f;
        fx[j] -= (dx / d) * f;
        fy[j] -= (dy / d) * f;
      }
    }

    for (const [a, b] of springs) {
      const dx = xs[b] - xs[a];
      const dy = ys[b] - ys[a];
      const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const rest = 46 + radii[a] + radii[b];
      const f = (d - rest) * 0.06;
      fx[a] += (dx / d) * f;
      fy[a] += (dy / d) * f;
      fx[b] -= (dx / d) * f;
      fy[b] -= (dy / d) * f;
    }

    const maxStep = 14 * alpha + 0.5;
    for (let i = 0; i < n; i++) {
      fx[i] -= xs[i] * 0.015;
      fy[i] -= ys[i] * 0.015;
      const len = Math.sqrt(fx[i] * fx[i] + fy[i] * fy[i]);
      const step = len > maxStep ? maxStep / len : 1;
      xs[i] += fx[i] * step;
      ys[i] += fy[i] * step;
    }
  }

  // Passes anti-chevauchement, jusqu'à ce qu'il n'y en ait plus : un peu d'air entre chaque nœud.
  for (let pass = 0, moved = true; moved && pass < 120; pass++) {
    moved = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = xs[j] - xs[i];
        const dy = ys[j] - ys[i];
        const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
        const min = radii[i] + radii[j] + 8;
        if (d >= min) continue;
        moved = true;
        const push = (min - d) / 2;
        xs[i] -= (dx / d) * push;
        ys[i] -= (dy / d) * push;
        xs[j] += (dx / d) * push;
        ys[j] += (dy / d) * push;
      }
    }
  }

  // Recentrage sur le centre de masse.
  const cx = n ? xs.reduce((s, v) => s + v, 0) / n : 0;
  const cy = n ? ys.reduce((s, v) => s + v, 0) / n : 0;
  return new Map(nodes.map((node, i) => [node.id, { x: xs[i] - cx, y: ys[i] - cy }]));
}

export type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

/** Rectangle qui contient tous les nœuds, rayons compris. */
export function graphBounds(nodes: LayoutNode[], positions: Map<string, Point>): Bounds {
  const b: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const node of nodes) {
    const p = positions.get(node.id);
    if (!p) continue;
    const r = nodeRadius(node);
    b.minX = Math.min(b.minX, p.x - r);
    b.minY = Math.min(b.minY, p.y - r);
    b.maxX = Math.max(b.maxX, p.x + r);
    b.maxY = Math.max(b.maxY, p.y + r);
  }
  return Number.isFinite(b.minX) ? b : { minX: 0, minY: 0, maxX: 0, maxY: 0 };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Cadrage qui fait tenir tout le graphe dans la vue, centré, sans trop zoomer un petit graphe. */
export function fitTransform(b: Bounds, width: number, height: number, padding = 40): Transform {
  const w = Math.max(b.maxX - b.minX, 1);
  const h = Math.max(b.maxY - b.minY, 1);
  const k = clamp(Math.min((width - 2 * padding) / w, (height - 2 * padding) / h), MIN_ZOOM, 1.5);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  return { x: width / 2 - k * cx, y: height / 2 - k * cy, k };
}

/** Zoom de `factor` autour d'un point de l'écran (le point sous les doigts ne bouge pas). */
export function zoomAt(t: Transform, factor: number, focal: Point): Transform {
  const k = clamp(t.k * factor, MIN_ZOOM, MAX_ZOOM);
  const gx = (focal.x - t.x) / t.k;
  const gy = (focal.y - t.y) / t.k;
  return { x: focal.x - k * gx, y: focal.y - k * gy, k };
}

/**
 * Nœud touché en un point de l'écran : le plus proche dont le disque (agrandi de `slop`
 * points pour les doigts) contient le point ; null s'il n'y en a pas.
 */
export function hitTest(
  nodes: LayoutNode[],
  positions: Map<string, Point>,
  t: Transform,
  screen: Point,
  slop = 12,
): string | null {
  let best: string | null = null;
  let bestD = Infinity;
  for (const node of nodes) {
    const p = positions.get(node.id);
    if (!p) continue;
    const d = Math.hypot(t.x + t.k * p.x - screen.x, t.y + t.k * p.y - screen.y);
    if (d <= nodeRadius(node) * t.k + slop && d < bestD) {
      best = node.id;
      bestD = d;
    }
  }
  return best;
}

export type GraphFilter = "all" | "person" | "note";

/** Ne garde que les personnes ou que les notes (et les liens entre elles) ; « all » garde tout. */
export function filterGraph<N extends LayoutNode, E extends LayoutEdge>(
  graph: { nodes: N[]; edges: E[] },
  filter: GraphFilter,
): { nodes: N[]; edges: E[] } {
  if (filter === "all") return graph;
  const nodes = graph.nodes.filter((n) => n.type === filter);
  const ids = new Set(nodes.map((n) => n.id));
  return { nodes, edges: graph.edges.filter((e) => ids.has(e.from) && ids.has(e.to)) };
}
