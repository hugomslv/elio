// Contenu et référencement du site public : adresse, pages, questions fréquentes, données structurées, llms.txt.
// Règle : rien d'invérifiable (ni « le meilleur », ni nombre d'utilisateurs, ni avis),
// et ne pas écrire qu'Elio est sur l'App Store tant que ce n'est pas vrai.

import type { Metadata } from "next";
import { PRICING, TRIAL_DAYS } from "./billing-core";

/** Adresse publique sans / final. Les adresses canoniques en dépendent : NEXT_PUBLIC_SITE_URL doit être le vrai domaine. */
export const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000").replace(/\/+$/, "");

/** Pages à indexer. */
export const PUBLIC_PAGES = ["/", "/prix", "/mentions-legales", "/cgv"] as const;
export type PublicPage = (typeof PUBLIC_PAGES)[number];

export const HOME_TITLE = "Elio · Parle. Elio s'occupe du reste.";
export const HOME_DESCRIPTION =
  "Dis-lui ta semaine en vrac : Elio remplit ton agenda, le recale quand tout bouge, t'envoie ta to-do chaque matin et se souvient de tes proches.";

/** Titre, description, adresse canonique (sans ?v= ni UTM) et aperçus de partage d'une page. */
export function pageMetadata(path: PublicPage, title: string, description?: string): Metadata {
  const image = { url: "/opengraph-image", width: 1200, height: 630, alt: "Elio : parle, Elio s'occupe du reste." };
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", siteName: "Elio", locale: "fr_CH", url: path, title, description, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

// ---------- Questions fréquentes ----------

/** `id` : court et stable, il sert de nom dans les statistiques. */
export type FaqItem = { id: string; q: string; a: string };

export const FAQ: readonly FaqItem[] = [
  {
    id: "carte",
    q: "Il faut une carte pour l'essai ?",
    a: `Non. Tu crées ton compte avec ton e-mail et tu as ${TRIAL_DAYS} jours pour tout essayer. Tu choisis une offre seulement si Elio te plaît.`,
  },
  {
    id: "agenda",
    q: "Ça marche avec mon agenda ?",
    a: "Elio écrit directement dans ton Google Agenda. Tes rendez-vous restent là où tu les vois déjà : sur ton téléphone, ton ordi, ta montre.",
  },
  {
    id: "horaire",
    q: "Je suis en cours ou en apprentissage, il connaît mon horaire ?",
    a: "Colle ton lien HyperPlanning une fois : tes cours apparaissent et Elio ne place jamais une révision ou une course pendant un cours.",
  },
  {
    id: "arreter",
    q: "Je peux arrêter quand je veux ?",
    a: "Oui, sans engagement. Tu résilies en deux clics depuis ton compte et Elio reste actif jusqu'à la fin de la période payée.",
  },
  {
    id: "donnees",
    q: "Qu'est-ce que vous faites de mes données ?",
    a: "Elles servent uniquement à faire tourner ton assistant. Elles ne sont ni vendues ni utilisées pour de la pub.",
  },
];

// ---------- Données structurées (JSON-LD) ----------

export const faqJsonLd = (items: readonly FaqItem[]) => ({
  "@type": "FAQPage",
  mainEntity: items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
});

/** Graphe de la page d'accueil. `faq` : la liste réellement affichée sur la page. */
export function homeJsonLd(faq: readonly FaqItem[]) {
  const url = siteUrl();
  const organization = { "@id": `${url}/#organisation` };
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", ...organization, name: "Elio", url: `${url}/`, logo: `${url}/icon` },
      { "@type": "WebSite", "@id": `${url}/#site`, name: "Elio", url: `${url}/`, inLanguage: "fr", publisher: organization },
      {
        "@type": "SoftwareApplication",
        name: "Elio",
        url: `${url}/`,
        description: `${HOME_DESCRIPTION} L'app iPhone est en préparation.`,
        applicationCategory: "LifestyleApplication",
        operatingSystem: "iOS",
        inLanguage: "fr",
        publisher: organization,
        offers: Object.values(PRICING).map((p) => ({
          "@type": "Offer",
          name: p.label,
          price: p.amount,
          priceCurrency: "CHF",
          url: `${url}/prix`,
        })),
      },
      { ...faqJsonLd(faq), "@id": `${url}/#faq` },
    ],
  };
}

// ---------- llms.txt ----------

export function llmsTxt(): string {
  const url = siteUrl();
  return `# Elio

> Assistant personnel en français, pensé en Suisse. On lui parle en vrac, à l'écrit ou à la voix : il range les rendez-vous et les tâches dans Google Agenda, les recale quand la journée change et retient les informations utiles sur les proches.

- État : l'app iPhone est en préparation, elle n'est pas encore sur l'App Store.
- Prix prévu : ${PRICING.monthly.amount} CHF par mois ou ${PRICING.yearly.amount} CHF par an, sans engagement, après un essai de ${TRIAL_DAYS} jours sans carte.
- Agenda : écrit dans Google Agenda. Les rendez-vous et les cours ne sont jamais déplacés, seules les tâches flexibles le sont.
- Études : lit un horaire HyperPlanning à partir de son lien.
- Chaque jour : to-do le matin, bilan le soir, rappel des anniversaires deux semaines avant et le jour même.
- Langue de l'interface : français.

## Pages

- [Accueil](${url}/) : fonctionnement et questions fréquentes
- [Prix](${url}/prix) : formules et essai
- [Mentions légales](${url}/mentions-legales) : éditeur et protection des données
- [Conditions générales](${url}/cgv)

## Questions fréquentes

${FAQ.map((f) => `### ${f.q}\n\n${f.a}`).join("\n\n")}
`;
}
