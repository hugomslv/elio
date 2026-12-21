// File d'attente d'un seul élément à la fois : utilisée pour l'enregistrement automatique des notes.

/**
 * Enveloppe `task` pour que deux appels ne tournent jamais en même temps : un appel fait pendant
 * qu'un autre est en cours attend la fin de celui-ci. Ainsi deux PATCH d'une même note ne peuvent
 * pas se croiser sur le réseau (un ancien texte ne peut pas écraser un plus récent).
 * Chaque appel renvoie une promesse qui se résout quand son tour est terminé, même si une tâche précédente a échoué.
 */
export function serialize(task: () => Promise<void>): () => Promise<void> {
  let tail: Promise<void> = Promise.resolve();
  return () => {
    const run = tail.then(task, task);
    tail = run.catch(() => {});
    return run;
  };
}
