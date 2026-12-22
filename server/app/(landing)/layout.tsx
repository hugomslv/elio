import type { Viewport } from "next";
import { Geist, Geist_Mono, Unbounded } from "next/font/google";
import Link from "next/link";
import { trackCta } from "@/lib/analytics-events";
import { appLink } from "@/lib/app-link";
import { waitlistOpen } from "@/lib/waitlist-form";
import { Analytics } from "../(site)/_components/Analytics";
import { ConsentBanner, ConsentLink } from "../(site)/_components/Consent";
import { Elio } from "./_components/Elio";
import "./landing.css";

const display = Unbounded({ subsets: ["latin"], weight: "600", variable: "--font-display" });
const text = Geist({ subsets: ["latin"], variable: "--font-text" });
// Seulement les jours de la semaine d'exemple : pas la peine de la précharger.
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono", preload: false });

export const viewport: Viewport = { themeColor: "#050608" };

/** Habillage de la page d'accueil, « Verre de nuit ». Les autres pages du site gardent le leur (app/(site)/layout.tsx). */
export default function LandingLayout({ children }: { children: React.ReactNode }) {
  const app = appLink();
  return (
    <div className={`lp ${display.variable} ${text.variable} ${mono.variable}`}>
      <header className="lp-wrap lp-header">
        <Link href="/" className="lp-brand" aria-label="Elio, accueil">
          <Elio />
          <span>elio</span>
        </Link>
        <a href="#questions" className="lp-header-link">
          Questions
        </a>
        {app && (
          <a href={app.url} className="lp-btn lp-btn-glass" {...trackCta("telecharger_entete")}>
            Installer
          </a>
        )}
        {!app && waitlistOpen() && (
          <a href="#liste" className="lp-btn lp-btn-glass" {...trackCta("entete")}>
            Être prévenu
          </a>
        )}
      </header>
      {children}
      <footer className="lp-wrap lp-footer">
        <p>Elio, l&apos;assistant agenda. Pensé en Suisse.</p>
        <nav aria-label="Pied de page">
          {/* Chargement complet exprès : la mesure d'audience ne suit jamais le visiteur dans son compte. */}
          <a href="/compte">Mon compte</a>
          <Link href="/confidentialite">Confidentialité</Link>
          <Link href="/aide">Aide</Link>
          <Link href="/mentions-legales">Mentions légales</Link>
          <Link href="/cgv">Conditions</Link>
          <ConsentLink />
        </nav>
      </footer>
      <ConsentBanner />
      <Analytics />
    </div>
  );
}
