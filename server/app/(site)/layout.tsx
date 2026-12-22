import Link from "next/link";
import { Analytics } from "./_components/Analytics";
import { ConsentBanner, ConsentLink } from "./_components/Consent";
import { waitlistOpen } from "@/lib/waitlist-form";
import { Logo } from "./_components/Logo";

/** Habillage du site public : en-tête collant et pied de page. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="site">
      <header className="site-header">
        <nav className="site-nav">
          <Link href="/" className="site-brand" aria-label="Elio, accueil">
            <Logo />
            <span>Elio</span>
          </Link>
          <div className="site-links">
            <Link href="/#etudiants">Étudiants</Link>
            {!waitlistOpen() && <Link href="/prix">Prix</Link>}
            {/* Chargement complet exprès : la mesure d'audience ne suit jamais le visiteur dans son compte. */}
            <a href="/compte" className="site-pill">
              Mon compte
            </a>
          </div>
        </nav>
      </header>
      <main>{children}</main>
      <footer className="site-footer">
        <div className="site-footer-inner">
          <div className="site-brand">
            <Logo />
            <span>Elio</span>
          </div>
          <p>Ton assistant de la vie de tous les jours. Pensé en Suisse.</p>
          <nav>
            {!waitlistOpen() && <Link href="/prix">Prix</Link>}
            <a href="/compte">Mon compte</a>
            <Link href="/mentions-legales">Mentions légales</Link>
            <Link href="/cgv">CGV</Link>
            <ConsentLink />
          </nav>
        </div>
      </footer>
      <ConsentBanner />
      <Analytics />
    </div>
  );
}
