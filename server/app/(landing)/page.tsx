import type { Metadata } from "next";
import { trackSection } from "@/lib/analytics-events";
import { appLink, pageAccess } from "@/lib/app-link";
import { faq, HOME_DESCRIPTION, HOME_TITLE, homeJsonLd, pageMetadata } from "@/lib/site";
import { siteChatOpen } from "@/lib/site-chat-core";
import { readLanding } from "@/lib/variant";
import { waitlistOpen } from "@/lib/waitlist-form";
import { Faq } from "../(site)/_components/Faq";
import { JsonLd } from "../(site)/_components/JsonLd";
import { LandingMarker } from "../(site)/_components/LandingMarker";
import { WaitlistForm } from "../(site)/_components/WaitlistForm";
import { Companion } from "./_components/Companion";
import { Download } from "./_components/Download";
import { Perch } from "./_components/Elio";
import { Hero } from "./_components/Hero";
import { Intro } from "./_components/Intro";
import { Phone } from "./_components/Phone";
import { Week } from "./_components/Week";

const store = appLink();
export const metadata: Metadata = {
  ...pageMetadata("/", HOME_TITLE, HOME_DESCRIPTION),
  // Bandeau « Ouvrir dans l'App Store » de Safari sur iPhone.
  ...(store?.id && { itunes: { appId: store.id } }),
};

/** Page d'accueil. A et B ne diffèrent que par le haut de page, la première phrase d'Elio et l'écran montré dans « Ta to-do ». */
export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const landing = await readLanding(searchParams);
  const app = appLink();
  const access = pageAccess(app, waitlistOpen());
  const questions = faq(app);
  return (
    <>
      <Intro />
      <LandingMarker landing={landing} />
      <JsonLd data={homeJsonLd(questions, app)} />
      <main className="lp-main">
        <Hero variant={landing.variant} access={access} app={app} />

        <section className="lp-wrap lp-split" id="comment" {...trackSection("comment")}>
          <div className="lp-copy">
            <h2>Ça bouge&nbsp;? Elio décale.</h2>
            <p className="lp-text">
              Un rendez-vous tombe pile sur ta révision&nbsp;: Elio la remet dans un autre trou de ta semaine, et il te dit ce qu&apos;il a changé.
              Tu préfères qu&apos;il te demande avant&nbsp;? C&apos;est un réglage.
            </p>
            <p className="lp-text lp-strong">Tes cours et tes rendez-vous restent où ils sont.</p>
          </div>
          <span className="lp-stage">
            <Perch className="perch-on-phone" />
            <Phone screen="agenda" />
          </span>
        </section>

        <section className="lp-wrap" id="etudiants" {...trackSection("etudiants")}>
          <div className="lp-split lp-split-end">
            <h2>Tes cours sont déjà dedans.</h2>
            <p className="lp-text">
              Colle ton lien HyperPlanning une fois. Elio connaît ton horaire et place le reste dans les vrais trous.
            </p>
          </div>
          <div className="week-stage">
            <Perch className="perch-week" />
            <Week />
          </div>
        </section>

        <section className="lp-wrap lp-panels" {...trackSection("benefices")}>
          <article className="lp-panel">
            <h2>Ta to-do arrive le matin.</h2>
            <p className="lp-text">
              Une notification avec tes tâches du jour, à l&apos;heure que tu choisis. Ce qui n&apos;est pas coché passe à demain.
            </p>
            <span className="lp-stage">
              <Perch className="perch-on-phone" />
              <Phone screen={landing.variant === "b" ? "today" : "todo"} cropped />
            </span>
          </article>
          <article className="lp-panel">
            <h2>Il se souvient des gens que tu aimes.</h2>
            <p className="lp-text">
              Dis-lui que Zoé est allergique aux noix et fête ses 21 ans le 23 janvier. Il garde l&apos;info et te prévient avant.
            </p>
            <span className="lp-stage">
              <Perch className="perch-on-phone perch-right" />
              <Phone screen="person" cropped />
            </span>
          </article>
        </section>

        <section className="lp-wrap lp-faq" id="questions" {...trackSection("faq")}>
          <h2>Tu te demandes sûrement</h2>
          <Faq items={questions} />
        </section>

        <section className="lp-wrap lp-final" id="liste" {...trackSection(access === "liste" ? "liste_attente" : "cta_final")}>
          <Perch className="perch-final" />
          <h2>Raconte-lui ta semaine.</h2>
          {app ? (
            <Download app={app} cta="telecharger_final" />
          ) : access === "liste" ? (
            <>
              <p className="lp-text">Laisse ton e-mail, Elio te fait signe dès qu&apos;il est prêt.</p>
              <WaitlistForm placement="cta_final" submitLabel="Rejoindre la liste" />
            </>
          ) : (
            <p className="lp-text">L&apos;app iPhone est en préparation. Elle arrive bientôt.</p>
          )}
        </section>
      </main>
      <Companion variant={landing.variant} access={access} app={app} ai={siteChatOpen()} />
    </>
  );
}
