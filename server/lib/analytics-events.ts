// Tous les événements de mesure d'audience du site public, au même endroit et typés.
// Règle : jamais de donnée personnelle ici (ni e-mail, ni nom, ni texte saisi).
// Les sections, boutons et questions se déclarent dans le HTML avec les aides data-* ci-dessous :
// les pages restent des composants serveur, components/Analytics écoute le document.

import type { Variant } from "./landing-types";

/** Clé de l'expérience dans PostHog. Doit être identique à la « feature flag key » de l'expérience. */
export const EXPERIMENT_KEY = "landing-ab";

/** Sections suivies. Une nouvelle section des versions A ou B s'ajoute ici. */
export type SectionId = "hero" | "comment" | "benefices" | "etudiants" | "faq" | "liste_attente" | "cta_final" | "prix";

/** Emplacement des boutons principaux. */
export type CtaId = "telecharger_entete" | "telecharger_hero" | "telecharger_final" | "telecharger_elio" | "entete" | "elio" | "hero" | "hero_secondaire" | "cta_final" | "prix_mensuel" | "prix_annuel";

/** Où le formulaire de liste d'attente est posé. */
export type FormPlacement = "hero" | "section" | "cta_final" | "offre";

export type SignupError = "invalide" | "debit" | "serveur" | "reseau";

export type ScrollMark = 25 | 50 | 75 | 100;

/** Nom de l'événement → ses propriétés. La variante, la source et le consentement sont ajoutés tout seuls. */
export type AnalyticsEvents = {
  /** Le visiteur a vu une variante : événement d'exposition de l'expérience PostHog. */
  exposition_landing: { variante: Variant };
  section_vue: { section: SectionId };
  /** Secondes passées depuis le dernier envoi : faire la somme par section. `page` : l'événement peut partir après le changement de page. */
  section_temps: { section: SectionId; secondes: number; page: string };
  defilement: { pourcentage: ScrollMark };
  clic_bouton: { emplacement: CtaId };
  formulaire_debut: { emplacement: FormPlacement };
  inscription_reussie: { emplacement: FormPlacement };
  inscription_erreur: { emplacement: FormPlacement; raison: SignupError };
  faq_ouverte: { question: string };
  /** L'animation d'entrée est finie : regardée jusqu'au bout ou passée d'un geste. */
  intro: { fin: "vue" | "passee" };
  /** Le visiteur a touché Elio et ouvert le petit chat. */
  elio_ouvert: Record<never, never>;
  elio_question: { question: string };
};

export type EventName = keyof AnalyticsEvents;

/** À étaler sur une balise : `<section {...trackSection("hero")}>`. */
export const trackSection = (id: SectionId) => ({ "data-section": id });
/** À étaler sur un lien ou un bouton : `<Link {...trackCta("hero")}>`. */
export const trackCta = (id: CtaId) => ({ "data-cta": id });
/** À étaler sur un `<details>` ; `id` est un identifiant court, pas le texte. */
export const trackFaq = (id: string) => ({ "data-faq": id });
