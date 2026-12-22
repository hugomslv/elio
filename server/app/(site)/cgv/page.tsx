import { billingEnabled, GRACE_DAYS, PRICING, TRIAL_DAYS } from "@/lib/billing-core";
import { APP, LEGAL } from "@/lib/legal";
import { pageMetadata } from "@/lib/site";
import { Info } from "../_components/Info";
import { SiteLink } from "../_components/SiteLink";

/** Version gratuite : conditions d'utilisation, sans prix. Les conditions de vente ne reviennent qu'avec BILLING_ENABLED=1. */
const title = () => (billingEnabled() ? "Conditions générales de vente" : "Conditions d'utilisation");

export const generateMetadata = () => pageMetadata("/cgv", `${title()} · ${APP}`);

export default function Terms() {
  return (
    <article className="section section-narrow legal">
      <p className="eyebrow">Informations légales</p>
      <h1 className="section-title">{title()}</h1>
      <p className="fine">
        Version du <Info k="version" />.
      </p>
      {billingEnabled() ? <SaleTerms /> : <FreeTerms />}
    </article>
  );
}

function FreeTerms() {
  return (
    <>
      <h2>1. De quoi il s&apos;agit</h2>
      <p>
        {APP} est un assistant personnel pour ton agenda, tes tâches, tes notes et tes proches, dans une app iPhone et sur ce site. Il est
        proposé par <Info k="nom" />, <Info k="adresse" /> (« nous »). En créant un compte, tu acceptes ces conditions.
      </p>

      <h2>2. C&apos;est gratuit</h2>
      <p>
        {APP} est gratuit et l&apos;app ne te demande aucun moyen de paiement. Si une offre payante arrive un jour, rien ne te sera facturé sans
        que tu l&apos;aies choisie.
      </p>

      <h2>3. Ton compte</h2>
      <p>
        Tu te connectes avec ton adresse e-mail. Le compte est personnel : protège l&apos;accès à ta boîte mail et à ton téléphone. Si tu as moins
        de 16 ans, demande d&apos;abord l&apos;accord d&apos;un parent ou de la personne qui a l&apos;autorité parentale.
      </p>

      <h2>4. Ce que fait l&apos;IA, et ses limites</h2>
      <p>
        {APP} utilise une IA pour comprendre tes messages. Elle peut mal comprendre, oublier ou inventer. Vérifie toi-même ce qui compte :
        examens, rendez-vous médicaux, délais, trains. {APP} n&apos;est pas un service d&apos;urgence et ne donne pas de conseils médicaux,
        juridiques ou financiers.
      </p>

      <h2>5. Ce qu&apos;on te demande</h2>
      <ul>
        <li>Respecte la loi et les autres. Les infos que tu notes sur tes proches restent sous ta responsabilité.</li>
        <li>Relie seulement des comptes et des agendas que tu as le droit d&apos;utiliser.</li>
        <li>N&apos;essaie pas de contourner la sécurité ou les limites d&apos;usage, ni d&apos;accéder aux données de quelqu&apos;un d&apos;autre.</li>
      </ul>
      <p>Le nombre de messages est limité, pour que le service reste gratuit et disponible pour tout le monde.</p>

      <h2>6. Tes contenus</h2>
      <p>
        Ce que tu confies à {APP} t&apos;appartient. Tu nous autorises seulement à l&apos;utiliser pour te fournir le service. Ce qui se passe avec
        tes données est expliqué dans la <SiteLink href="/confidentialite">page de confidentialité</SiteLink>.
      </p>

      <h2>7. Disponibilité</h2>
      <p>
        Nous faisons de notre mieux, sans garantir que le service marche en permanence ni sans erreur. Il dépend d&apos;autres sociétés (IA,
        hébergement, agendas). Nous pouvons changer ou arrêter une fonction, ou le service entier. Dans ce dernier cas, nous te prévenons à
        l&apos;avance si c&apos;est possible.
      </p>

      <h2>8. Responsabilité</h2>
      <p>
        Le service est fourni gratuitement et tel quel. Dans les limites de la loi, nous ne répondons pas des dommages dus à une erreur de
        l&apos;IA, à une panne, à une perte de données ou à un rendez-vous manqué. Cela ne limite pas notre responsabilité quand la loi
        l&apos;interdit, notamment en cas de faute intentionnelle ou de négligence grave.
      </p>

      <h2>9. Arrêter</h2>
      <p>
        Tu peux supprimer ton compte quand tu veux, dans l&apos;app ou sur ce site (voir l&apos;<SiteLink href="/aide#supprimer">aide</SiteLink>). Nous
        pouvons bloquer ou fermer un compte qui enfreint gravement ces conditions.
      </p>

      <h2>10. L&apos;App Store</h2>
      <p>
        L&apos;app téléchargée sur l&apos;App Store est aussi soumise au{" "}
        <a href="https://www.apple.com/legal/internet-services/itunes/dev/stdeula/" target="_blank" rel="noreferrer">
          contrat de licence standard d&apos;Apple
        </a>
        . Apple n&apos;est pas responsable du service ni de son assistance : c&apos;est à nous qu&apos;il faut écrire.
      </p>

      <h2>11. Changements, droit et for</h2>
      <p>
        Si ces conditions changent, la date en haut change aussi. Nous annonçons un changement important avant qu&apos;il s&apos;applique. Le
        droit suisse s&apos;applique. For : <Info k="for" />, sous réserve des fors et des règles impératifs qui te protègent là où tu vis.
      </p>

      <h2>Contact</h2>
      <p>
        <Info k="email" />
      </p>
    </>
  );
}

/** Ancien texte de vente : à reprendre avant de vendre. */
function SaleTerms() {
  return (
    <>
      <h2>1. Objet</h2>
      <p>
        Les présentes conditions régissent l&apos;abonnement au service Elio, assistant personnel d&apos;organisation accessible par
        l&apos;application et le site, proposé par <Info k="nom" /> (ci-après « nous »).
      </p>

      <h2>2. Essai gratuit</h2>
      <p>
        Chaque nouveau compte bénéficie d&apos;un essai gratuit de {TRIAL_DAYS} jours, sans moyen de paiement. À la fin de l&apos;essai,
        l&apos;assistant n&apos;est plus disponible tant qu&apos;aucun abonnement n&apos;est souscrit ; tes données restent accessibles.
      </p>

      <h2>3. Prix</h2>
      <p>
        L&apos;abonnement coûte {PRICING.monthly.amount} CHF par mois ou {PRICING.yearly.amount} CHF par an, {LEGAL.tva ? "TVA comprise" : "sans TVA (non assujetti)"}.
        Les prix peuvent évoluer ; toute modification est annoncée au moins 30 jours à l&apos;avance et s&apos;applique à la période suivante.
      </p>

      <h2>4. Paiement et renouvellement</h2>
      <p>
        Le paiement s&apos;effectue d&apos;avance, par carte bancaire ou un autre moyen proposé lors du paiement, via notre prestataire Stripe. L&apos;abonnement se renouvelle
        automatiquement à la fin de chaque période. En cas de paiement refusé, le service reste disponible {GRACE_DAYS} jours, puis est
        suspendu jusqu&apos;à régularisation.
      </p>

      <h2>5. Résiliation</h2>
      <p>
        Tu peux résilier à tout moment depuis ton compte (« Gérer mon abonnement »). La résiliation prend effet à la fin de la période en
        cours ; aucun remboursement au prorata n&apos;est effectué, sauf disposition légale contraire.
      </p>

      <h2>6. Disponibilité du service</h2>
      <p>
        Nous faisons de notre mieux pour qu&apos;Elio soit disponible en permanence, sans pouvoir le garantir. Elio s&apos;appuie sur des
        services tiers (Google Agenda, HyperPlanning, Claude) dont nous ne maîtrisons pas la disponibilité.
      </p>

      <h2>7. Responsabilité</h2>
      <p>
        Elio est une aide à l&apos;organisation. Tu restes responsable de vérifier tes rendez-vous et échéances importants. Notre
        responsabilité est limitée au montant payé pour les douze derniers mois, dans les limites autorisées par la loi.
      </p>

      <h2>8. Données personnelles</h2>
      <p>
        Le traitement de tes données est décrit dans la <SiteLink href="/confidentialite">page de confidentialité</SiteLink>.
      </p>

      <h2>9. Droit applicable et for</h2>
      <p>
        Les présentes conditions sont soumises au droit suisse. For : <Info k="for" />, sous réserve des fors impératifs
        prévus en faveur des consommateurs.
      </p>

      <h2>Contact</h2>
      <p>
        <Info k="email" />
      </p>
    </>
  );
}
