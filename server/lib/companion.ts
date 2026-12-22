// Logique pure d'Elio sur la page d'accueil (sans DOM) : où il se pose, comment il vole, où va sa bulle, où il regarde.
// Toutes les mesures sont en pixels d'écran ; x et y désignent toujours le centre d'Elio.

export type Spot = { x: number; y: number; size: number };
export type Point = { x: number; y: number };

/** Bande de l'écran (part de la hauteur) où un perchoir est utilisable. La sortie est plus large que l'entrée : il n'hésite pas. */
const ENTER = [0.14, 0.78] as const;
const LEAVE = [0.07, 0.88] as const;

/**
 * Perchoir à occuper parmi ceux de la page, -1 pour rester dans son coin comme une bulle de chat.
 * `current` : perchoir occupé en ce moment. Un perchoir de taille 0 est masqué par le CSS (autre taille d'écran).
 */
export function pickPerch(perches: readonly Spot[], current: number, viewportHeight: number): number {
  const within = (s: Spot | undefined, [top, bottom]: readonly [number, number]) =>
    !!s && s.size > 0 && s.y >= viewportHeight * top && s.y <= viewportHeight * bottom;
  let best = -1;
  let bestDistance = Infinity;
  perches.forEach((s, i) => {
    if (!within(s, ENTER)) return;
    const distance = Math.abs(s.y - viewportHeight * 0.42);
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  });
  // Il garde sa place tant qu'elle est visible, sauf si une autre est nettement mieux placée.
  if (within(perches[current], LEAVE)) {
    const distance = Math.abs(perches[current].y - viewportHeight * 0.42);
    if (best === -1 || distance - bestDistance < viewportHeight * 0.12) return current;
  }
  return best;
}

export type Spring = { value: number; velocity: number };

/** Avance un ressort de `dt` secondes. Le pas est découpé : un onglet qui rame ne fait pas exploser le mouvement. */
export function stepSpring(s: Spring, target: number, stiffness: number, damping: number, dt: number): Spring {
  let { value, velocity } = s;
  let left = Math.min(Math.max(dt, 0), 0.1);
  while (left > 0) {
    const h = Math.min(left, 1 / 120);
    velocity += (-stiffness * (value - target) - damping * velocity) * h;
    value += velocity * h;
    left -= h;
  }
  return { value, velocity };
}

/** Étirement dans le sens du vol : angle en radians, `along` dans ce sens, `across` en travers (volume constant). */
export function stretch(vx: number, vy: number): { angle: number; along: number; across: number } {
  const amount = Math.min(Math.hypot(vx, vy) / 9000, 0.22);
  return { angle: Math.atan2(vy, vx), along: 1 + amount, across: 1 / (1 + amount) };
}

export type BubbleSide = "gauche" | "droite" | "dessus" | "dessous";

/** Place la bulle à côté d'Elio si elle tient, sinon au-dessus, sinon dessous. Elle ne sort jamais de l'écran. */
export function placeBubble(
  elio: Spot,
  bubble: { width: number; height: number },
  viewport: { width: number; height: number },
): { left: number; top: number; side: BubbleSide } {
  const edge = 12;
  // L'anneau dépasse de la boule : la bulle s'écarte un peu plus que le rayon.
  const reach = elio.size * 0.68 + 8;
  const clamp = (v: number, size: number, max: number) => Math.max(edge, Math.min(v, max - size - edge));
  const top = clamp(elio.y - bubble.height * 0.62, bubble.height, viewport.height);
  const right = elio.x + reach;
  const left = elio.x - reach - bubble.width;
  const fitsRight = right + bubble.width <= viewport.width - edge;
  const fitsLeft = left >= edge;
  if (fitsRight && (elio.x < viewport.width / 2 || !fitsLeft)) return { left: right, top, side: "droite" };
  if (fitsLeft) return { left, top, side: "gauche" };
  const centered = clamp(elio.x - bubble.width / 2, bubble.width, viewport.width);
  const above = elio.y - elio.size * 0.62 - 10 - bubble.height;
  if (above >= edge) return { left: centered, top: above, side: "dessus" };
  return { left: centered, top: elio.y + elio.size * 0.62 + 10, side: "dessous" };
}

/** Regard vers un point : dans le disque unité, plein à partir de `reach` pixels. */
export function gazeToward(from: Point, to: Point, reach = 240): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 1) return { x: 0, y: 0 };
  const strength = Math.min(1, distance / reach);
  return { x: (dx / distance) * strength, y: (dy / distance) * strength };
}

/** Temps d'affichage d'une bulle (ms) : assez pour la lire deux fois. */
export const readingTime = (text: string) => Math.min(7000, 2200 + text.length * 55);
