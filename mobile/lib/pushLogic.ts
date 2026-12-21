// Logique pure des notifications (sans module natif) : testée dans tests/pushLogic.test.ts.

/** Après « Plus tard », Elio ne repropose les notifications qu'au bout de 14 jours. */
export const ASK_AGAIN_AFTER_MS = 14 * 24 * 60 * 60 * 1000;

export type PermissionState = {
  status: "granted" | "denied" | "undetermined";
  granted: boolean;
  canAskAgain: boolean;
  /** iOS : autorisation provisoire (notifications livrées en silence), suffisante pour envoyer. */
  provisional?: boolean;
};

/**
 * Que faire à l'ouverture de l'app, une fois connecté :
 *  - register : déjà autorisé, on (ré)envoie le jeton au serveur ;
 *  - ask : jamais demandé, on montre l'écran explicatif ;
 *  - wait : refusé, ou « Plus tard » récent : on ne dérange pas.
 */
export function pushStep(perm: PermissionState, dismissedAt: number | null, now: number): "register" | "ask" | "wait" {
  if (perm.granted || perm.provisional) return "register";
  if (perm.status !== "undetermined" || !perm.canAskAgain) return "wait";
  if (dismissedAt !== null && Number.isFinite(dismissedAt) && now - dismissedAt < ASK_AGAIN_AFTER_MS) return "wait";
  return "ask";
}

/** Écrans que le serveur peut viser dans `data.url` (voir server/lib/routines.ts). */
const ROUTES = { "/": "/", "/people": "/people" } as const;
export type PushRoute = (typeof ROUTES)[keyof typeof ROUTES];

/** Écran à ouvrir quand on touche une notification ; null si l'adresse est inconnue (l'app s'ouvre simplement). */
export function routeForUrl(url: unknown): PushRoute | null {
  if (typeof url !== "string") return null;
  const path = url.split(/[?#]/)[0].replace(/(.)\/+$/, "$1");
  return Object.hasOwn(ROUTES, path) ? ROUTES[path as keyof typeof ROUTES] : null;
}

type ConstantsLike = {
  easConfig?: { projectId?: string | null } | null;
  expoConfig?: { extra?: { eas?: { projectId?: unknown } } | null } | null;
};

/** Identifiant du projet EAS (écrit dans app.json par `eas init`), nécessaire pour obtenir un jeton Expo. */
export function resolveProjectId(c: ConstantsLike): string | null {
  const id = c.easConfig?.projectId ?? c.expoConfig?.extra?.eas?.projectId;
  return typeof id === "string" && id.trim() ? id.trim() : null;
}
