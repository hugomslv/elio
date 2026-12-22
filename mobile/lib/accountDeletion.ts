// Logique pure de la suppression de compte (ELIO-40) : confirmation tapée, puis ordre des étapes.
// Testée dans tests/accountDeletion.test.ts ; branchée dans components/DangerZone.tsx.

/** Mot à taper pour confirmer (le serveur l'exige aussi, voir server/app/api/account). */
export const DELETE_WORD = "SUPPRIMER";

/** Accepte « supprimer » ou « SUPPRIMER » avec des espaces autour : c'est l'intention qui compte. */
export const isDeleteWord = (text: string) => text.trim().toUpperCase() === DELETE_WORD;

/** Clés AsyncStorage propres à Elio (« elio.* ») ; la session Supabase est fermée à part, par signOut. */
export const elioKeys = (keys: readonly string[]) => keys.filter((k) => k.startsWith("elio."));

export type DeleteAccountDeps = {
  /** DELETE /api/account : lève une erreur si le serveur n'a pas tout supprimé. */
  remoteDelete: () => Promise<void>;
  /** Widget vidé, jeton de notification et état local oubliés. */
  clearLocal: () => Promise<void>;
  /** Ferme la session sur cet appareil : l'app revient à l'écran de connexion. */
  signOut: () => Promise<void>;
};

/**
 * Le serveur d'abord : s'il échoue, rien n'est effacé ici et l'utilisateur peut relancer (le serveur reprend
 * là où il s'est arrêté). Ensuite le nettoyage local, qui ne doit jamais empêcher la déconnexion.
 */
export async function deleteAccountFlow(deps: DeleteAccountDeps): Promise<void> {
  await deps.remoteDelete();
  await deps.clearLocal().catch(() => undefined);
  await deps.signOut();
}
