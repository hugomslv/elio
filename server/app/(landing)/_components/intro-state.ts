"use client";

// L'intro et Elio se parlent ici : il attend la fin de l'intro pour sortir de l'écran et se poser.

let over = false;
const waiting = new Set<() => void>();

/** L'intro est finie, passée, ou n'a pas lieu d'être. */
export function endIntro() {
  if (over) return;
  over = true;
  for (const run of waiting) run();
  waiting.clear();
}

export const introIsOver = () => over;

/** Appelle `run` à la fin de l'intro, tout de suite si elle est déjà finie. Renvoie de quoi annuler. */
export function afterIntro(run: () => void): () => void {
  if (over) {
    run();
    return () => {};
  }
  waiting.add(run);
  return () => waiting.delete(run);
}
