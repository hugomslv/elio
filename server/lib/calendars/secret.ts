// Chiffrement au repos des secrets d'agenda (mot de passe pour app iCloud, refresh token Microsoft).
// AES-256-GCM, clé de 32 octets dans CALENDAR_SECRET_KEY. Un secret ne sort jamais en clair de ce module
// ailleurs que vers le fournisseur concerné : jamais renvoyé par l'API, jamais écrit dans les logs.

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = "v1";

export class SecretKeyMissing extends Error {
  constructor() {
    super("CALENDAR_SECRET_KEY manque ou n'est pas une clé de 32 octets : impossible de relier iCloud ou Outlook.");
  }
}

/** Clé de 32 octets écrite en hexadécimal (64 caractères) ou en base64. null si absente ou mal formée. */
export function parseKey(raw: string | undefined): Buffer | null {
  const value = raw?.trim();
  if (!value) return null;
  const key = /^[0-9a-f]{64}$/i.test(value) ? Buffer.from(value, "hex") : Buffer.from(value, "base64");
  return key.length === 32 ? key : null;
}

function envKey(): Buffer {
  const key = parseKey(process.env.CALENDAR_SECRET_KEY);
  if (!key) throw new SecretKeyMissing();
  return key;
}

/** Chiffre un secret : « v1.<iv>.<tag>.<texte chiffré> », en base64url. Un nouvel IV aléatoire à chaque fois. */
export function seal(plain: string, key: Buffer = envKey()): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [VERSION, iv, cipher.getAuthTag(), data].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

/** Déchiffre ; lève une erreur (sans citer la valeur) si le texte a été modifié ou si la clé n'est pas la bonne. */
export function open(sealed: string, key: Buffer = envKey()): string {
  const [version, iv, tag, data] = sealed.split(".");
  if (version !== VERSION || !iv || !tag || data === undefined) throw new Error("Secret d'agenda illisible");
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("Secret d'agenda illisible (clé changée ou donnée modifiée)");
  }
}
