import { AppModeProvider } from "../(site)/_components/SiteLink";

/** Pages ouvertes par l'app : ni menu, ni pied de page, ni bandeau, ni PostHog. Ne rien ajouter ici qui mesure ou qui vend. */
export default function InAppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="site">
      <main>
        <AppModeProvider>{children}</AppModeProvider>
      </main>
    </div>
  );
}
