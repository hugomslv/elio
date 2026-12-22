/**
 * Limite de débit en mémoire : `max` passages par clé et par fenêtre.
 * Chaque instance du serveur a son propre compteur : c'est un frein, pas une garantie.
 */
export function createRateLimit({ max, windowMs, maxKeys = 5000 }: { max: number; windowMs: number; maxKeys?: number }) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return function allow(key: string, now = Date.now()): boolean {
    const hit = hits.get(key);
    if (hit && hit.resetAt > now) {
      hit.count += 1;
      return hit.count <= max;
    }
    if (hits.size >= maxKeys) {
      for (const [k, h] of hits) if (h.resetAt <= now) hits.delete(k);
      // Toujours plein : on oublie la plus ancienne clé plutôt que de laisser la mémoire grossir.
      if (hits.size >= maxKeys) hits.delete(hits.keys().next().value!);
    }
    hits.delete(key); // remise en fin de file : l'ordre de la Map reste celui des fenêtres
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  };
}
