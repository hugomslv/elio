// Contenu et référencement du site public : adresse, pages, questions fréquentes, données structurées, llms.txt.
// Règle : rien d'invérifiable (ni « le meilleur », ni nombre d'utilisateurs, ni avis),
// pas de prix ni d'essai tant que joe ne les a pas fixés, et ne pas écrire qu'Elio est sur l'App Store tant que ce n'est pas vrai.

import type { Metadata } from "next";

/** Adresse publique sans / final. Les adresses canoniques en dépendent : NEXT_PUBLIC_SITE_URL doit être le vrai domaine. */
export const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000").replace(/\/+$/, "");

export type PublicPage = "/" | "/prix" | "/mentions-legales" | "/cgv";
/**
 * Pages à indexer (sitemap). Les autres sont en noindex : le prix n'est pas décidé et les pages légales ont encore des
 * « À compléter ». Les ajouter ici quand elles sont prêtes.
 */
export const INDEXED_PAGES: readonly PublicPage[] = ["/"];

export const HOME_TITLE = "Elio, l'assistant qui remplit ton agenda tout seul";
export const HOME_DESCRIPTION =
  "Dis ta semaine en vrac, Elio la range dans ton Google Agenda et décale tes tâches quand ça bouge. Pour les étudiants et les apprentis.";

/** Titre, description, adresse canonique (sans ?v= ni UTM) et aperçus de partage d'une page. */
export function pageMetadata(path: PublicPage, title: string, description?: string): Metadata {
  const image = { url: "/opengraph-image", width: 1200, height: 630, alt: "Elio, une petite planète bleue avec des yeux : dis ta semaine, Elio la range." };
  return {
    title,
    description,
    alternates: { canonical: path },
    ...(INDEXED_PAGES.includes(path) ? {} : { robots: { index: false, follow: true } }),
    openGraph: { type: "website", siteName: "Elio", locale: "fr_CH", url: path, title, description, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

// ---------- Questions fréquentes ----------

/** `id` : court et stable, il sert de nom dans les statistiques. */
export type FaqItem = { id: string; q: string; a: string };

export const FAQ: readonly FaqItem[] = [
  {
    id: "elio",
    q: "C'est quoi Elio ?",
    a: "Elio est un assistant de vie sur iPhone. Tu lui parles ou tu lui écris en vrac, il remplit ton Google Agenda, prépare ta to-do du matin et retient les infos sur tes proches.",
  },
  {
    id: "quand",
    q: "Quand est-ce que je peux l'avoir ?",
    a: "Elio n'est pas encore ouvert au public. L'app iPhone est en préparation.",
  },
  {
    id: "horaire",
    q: "Ça marche avec HyperPlanning ?",
    a: "Oui, si ton école autorise l'export iCal. Tu colles ton lien une fois et Elio tient compte de tes cours.",
  },
  {
    id: "deplacer",
    q: "Elio peut déplacer mes rendez-vous ?",
    a: "Non. Il déplace seulement les tâches flexibles, comme une révision ou des courses. Les cours et les rendez-vous ne bougent pas.",
  },
  {
    id: "prix",
    q: "Combien ça coûte ?",
    a: "Le prix n'est pas encore fixé.",
  },
  {
    id: "donnees",
    q: "Que deviennent mes données ?",
    a: "Elles servent à faire marcher ton assistant et ne sont ni vendues ni utilisées pour de la pub. Tes messages sont analysés par Claude, l'IA d'Anthropic.",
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
- Prix : pas encore fixé.
- Agenda : écrit dans Google Agenda. Les rendez-vous et les cours ne sont jamais déplacés, seules les tâches flexibles le sont.
- Études : lit un horaire HyperPlanning à partir de son lien.
- Chaque jour : to-do le matin, bilan le soir, rappel des anniversaires deux semaines avant et le jour même.
- Langue de l'interface : français.

## Pages

- [Accueil](${url}/) : fonctionnement et questions fréquentes

## Questions fréquentes

${FAQ.map((f) => `### ${f.q}\n\n${f.a}`).join("\n\n")}
`;
}
