import Link from "next/link";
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
            <Link href="/prix">Prix</Link>
            <Link href="/compte" className="site-pill">
              Mon compte
            </Link>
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
            <Link href="/prix">Prix</Link>
            <Link href="/compte">Mon compte</Link>
            <Link href="/mentions-legales">Mentions légales</Link>
            <Link href="/cgv">CGV</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
