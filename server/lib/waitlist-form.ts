// Liste d'attente : ce que le formulaire et le serveur partagent (sans zod, pour ne pas alourdir la page).

import type { Attribution } from "./analytics-core";
import type { Variant } from "./landing-types";

/** La liste d'attente est-elle ouverte ? (NEXT_PUBLIC_WAITLIST=1) */
export const waitlistOpen = () => process.env.NEXT_PUBLIC_WAITLIST === "1";

/** Événement envoyé sur `window` après une inscription : Elio réagit sur la page d'accueil. */
export const WAITLIST_JOINED = "elio:inscrit";

/** Nom du pot de miel : crédible pour un robot, et pas un champ que les navigateurs remplissent seuls. */
export const HONEYPOT = "site_web";

/**
 * Textes de consentement acceptés. Ne jamais modifier une version publiée : en ajouter une et changer CONSENT_VERSION.
 * Le serveur enregistre le texte d'ici, pas celui qu'envoie le navigateur.
 */
export const CONSENT_TEXTS = {
  "2026-12": "En t'inscrivant, tu acceptes de recevoir par e-mail l'annonce de l'ouverture d'Elio. Rien d'autre. Pour te retirer de la liste, il suffit de répondre à cet e-mail ou de nous écrire.",
  "2026-12-prix": "En laissant ton adresse, tu acceptes de recevoir par e-mail l'annonce de l'ouverture d'Elio, une proposition de l'essayer avant et une ou deux questions sur ton avis. Rien d'autre. Ce n'est pas une commande : tu ne paies rien et tu ne t'engages à rien. Pour te retirer de la liste, il suffit de répondre à cet e-mail ou de nous écrire.",
} as const;
export type ConsentVersion = keyof typeof CONSENT_TEXTS;
export const CONSENT_VERSION: ConsentVersion = "2026-12";
export const CONSENT_TEXT = CONSENT_TEXTS[CONSENT_VERSION];
/** Texte de la page /offre (test de prix). */
export const PRICE_CONSENT_VERSION: ConsentVersion = "2026-12-prix";

export type WaitlistBody = { email: string; consent: ConsentVersion; variant: Variant | null; price?: number } & Attribution & { [HONEYPOT]?: string };
