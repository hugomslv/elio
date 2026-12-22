// Informations de l'éditeur, en UN seul endroit. Vides, elles s'affichent « [À compléter] » sur les pages légales ;
// remplies ici, toutes les pages sont propres d'un coup (vérifié par tests/legal.test.ts) et entrent dans le sitemap.

/** Nom de l'app dans les pages légales et d'aide. S'il change, le changer ici. */
export const APP = "Elio";

export type Legal = {
  /** Nom et prénom de la personne qui exploite l'app, ou raison sociale. */
  nom: string;
  /** « Personne physique », « Entreprise individuelle », « Sàrl »… */
  forme: string;
  /** Rue et numéro, NPA, localité, pays. */
  adresse: string;
  /** Contact, aide et demandes sur les données. */
  email: string;
  /** Localité du for, pour les conditions. */
  for: string;
  /** Date de version des textes, ex. « 5 janvier 2027 ». À changer à chaque modification d'un texte. */
  version: string;
  /** Pays ou région du projet Supabase (Supabase > Project Settings > General), ex. « à Zurich, en Suisse ». */
  regionBase: string;
  /** Durée des sauvegardes de la base : 7 jours avec l'offre Pro de Supabase, « aucune sauvegarde automatique » avec l'offre gratuite. */
  sauvegardes: string;
  /** Combien de temps la liste d'attente est gardée, ex. « 12 mois après l'ouverture ». Il faudra vraiment l'effacer. */
  listeAttente: string;
  /**
   * Engagement des prestataires, demandé par Apple (5.1.1(i)). À écrire seulement après avoir vérifié et accepté leurs contrats de
   * données (Supabase, Vercel, Anthropic, Resend, Expo), ex. « Leurs contrats les obligent à protéger tes données au moins
   * aussi bien que ce qui est décrit ici. »
   */
  protection: string;
  /** Facultatif : la ligne ne s'affiche que si elle est remplie. */
  ide?: string;
  tva?: string;
};

export const LEGAL: Legal = {
  nom: "",
  forme: "",
  adresse: "",
  email: "",
  for: "",
  version: "",
  regionBase: "",
  sauvegardes: "",
  listeAttente: "",
  protection: "",
};

export type LegalField = Exclude<keyof Legal, "ide" | "tva">;

/** Ce qui s'affiche entre crochets tant qu'un champ est vide. Sert aussi de liste des champs obligatoires. */
export const LEGAL_HINTS: Record<LegalField, string> = {
  nom: "nom de l'exploitant",
  forme: "forme juridique",
  adresse: "rue et numéro, NPA, localité, pays",
  email: "adresse e-mail de contact",
  for: "localité du for",
  version: "date",
  regionBase: "région de la base Supabase",
  sauvegardes: "durée des sauvegardes de la base",
  listeAttente: "durée de conservation de la liste d'attente",
  protection: "engagement des prestataires, après vérification de leurs contrats de données",
};

/** Champs encore vides. */
export const missingLegal = (legal: Legal = LEGAL): LegalField[] =>
  (Object.keys(LEGAL_HINTS) as LegalField[]).filter((k) => !legal[k].trim());

export const legalReady = (legal: Legal = LEGAL) => missingLegal(legal).length === 0;
