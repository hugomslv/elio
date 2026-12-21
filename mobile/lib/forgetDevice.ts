// Logique pure : oublier le jeton de notification de cet appareil à la déconnexion (ELIO-14).
// Testée dans tests/forgetDevice.test.ts ; branchée dans lib/api.ts.

import { withTimeout } from "./onboarding";

/** Hors ligne, on ne bloque pas la déconnexion plus de 4 s. */
export const FORGET_TIMEOUT_MS = 4000;

export type ForgetDeps = {
  /** Jeton Expo enregistré par cet appareil, ou null. */
  readToken: () => Promise<string | null>;
  clearToken: () => Promise<void>;
  /** Jeton d'accès encore valable pour prévenir le serveur, ou null (session perdue pour de bon). */
  accessToken: () => Promise<string | null>;
  /** DELETE /api/push/expo avec ce jeton d'accès ; lève une erreur en cas d'échec. */
  unregister: (pushToken: string, accessToken: string) => Promise<void>;
  timeoutMs?: number;
};

/**
 * - server : le serveur a retiré l'appareil, il ne recevra plus les notifications du compte ;
 * - local : impossible de prévenir le serveur (session expirée, hors ligne), le jeton est seulement
 *   oublié ici ; il changera de compte à la prochaine connexion, et le serveur le retirera de lui-même
 *   si l'app est désinstallée (reçus Expo) ;
 * - none : cet appareil n'avait pas de jeton.
 */
export type ForgetResult = "server" | "local" | "none";

/** Retire d'abord le jeton côté serveur si c'est possible, puis l'oublie localement dans tous les cas. */
export async function forgetDevice(deps: ForgetDeps): Promise<ForgetResult> {
  const token = await deps.readToken().catch(() => null);
  if (!token) return "none";
  let result: ForgetResult = "local";
  try {
    result = await withTimeout(
      (async () => {
        const access = await deps.accessToken();
        if (!access) return "local" as const;
        await deps.unregister(token, access);
        return "server" as const;
      })(),
      deps.timeoutMs ?? FORGET_TIMEOUT_MS,
    );
  } catch {
    // Réseau, 401, délai dépassé : on garde « local ».
  }
  await deps.clearToken().catch(() => undefined);
  return result;
}

/** Une seule déconnexion à la fois : plusieurs 401 simultanés ne lancent qu'une fois `run`. */
export function once(run: () => Promise<void>): () => Promise<void> {
  let pending: Promise<void> | null = null;
  return () => {
    pending ??= run().finally(() => {
      pending = null;
    });
    return pending;
  };
}
