// Liens système entrants : l'extension de partage ouvre « elio://dataUrl=… », qui n'est pas un écran.
// On le renvoie vers l'accueil ; useShareCapture (lib/share.tsx) ouvre ensuite l'écran « Partagé avec Elio ».

import { redirectSharePath } from "../lib/shareLogic";

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    return redirectSharePath(path);
  } catch {
    return "/";
  }
}
