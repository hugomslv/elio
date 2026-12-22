import { APP, LEGAL } from "@/lib/legal";
import { pageMetadata } from "@/lib/site";
import { Info } from "../_components/Info";
import { SiteLink } from "../_components/SiteLink";

export const metadata = pageMetadata("/mentions-legales", `Mentions légales · ${APP}`);

export default function LegalNotice() {
  return (
    <article className="section section-narrow legal">
      <p className="eyebrow">Informations légales</p>
      <h1 className="section-title">Mentions légales</h1>

      <h2>Éditeur du site et de l&apos;app</h2>
      <p>
        <Info k="nom" />
        <br />
        Forme juridique : <Info k="forme" />
        <br />
        Adresse : <Info k="adresse" />
        <br />
        E-mail : <Info k="email" />
        {LEGAL.ide && (
          <>
            <br />
            Numéro IDE : {LEGAL.ide}
          </>
        )}
        {LEGAL.tva && (
          <>
            <br />
            N° TVA : {LEGAL.tva}
          </>
        )}
      </p>

      <h2>Hébergement</h2>
      <p>Le site et le serveur de l&apos;app sont hébergés par Vercel Inc. (États-Unis). La base de données est hébergée par Supabase.</p>

      {/* Les versions de l'app déjà installées ouvrent encore /mentions-legales#donnees : garder cette ancre. */}
      <h2 id="donnees">Protection des données</h2>
      <p>
        Quelles données {APP} utilise, pourquoi, chez qui elles vont et comment les effacer : tout est dans la{" "}
        <SiteLink href="/confidentialite">page de confidentialité</SiteLink>.
      </p>

      <h2>Conditions et aide</h2>
      <p>
        Les règles d&apos;utilisation sont dans les <SiteLink href="/cgv">conditions</SiteLink>. Une question ou un problème : <SiteLink href="/aide">page d&apos;aide</SiteLink>.
      </p>

      <h2>Propriété intellectuelle</h2>
      <p>Les textes, le nom {APP}, le logo et le design de ce site sont protégés. Toute reproduction sans autorisation est interdite.</p>
    </article>
  );
}
