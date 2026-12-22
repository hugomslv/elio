/**
 * Relier un nouveau compte iCloud ? Non par défaut : l'examen d'Apple peut refuser une app qui demande un mot de passe pour app, et
 * l'agenda de l'iPhone lit déjà iCloud. ICLOUD_ENABLED=1 rouvre la liaison. Éteint, un iCloud déjà relié marche encore et se délie.
 */
export const icloudEnabled = (env: Record<string, string | undefined> = process.env) => env.ICLOUD_ENABLED === "1";
