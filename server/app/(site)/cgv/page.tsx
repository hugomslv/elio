import { billingEnabled, GRACE_DAYS, PRICING, TRIAL_DAYS } from "@/lib/billing-core";
import { pageMetadata } from "@/lib/site";
import { Todo } from "../_components/Todo";

export const metadata = pageMetadata("/cgv", "Conditions générales de vente · Elio");

export default function Terms() {
  return (
    <article className="section section-narrow legal">
      <p className="eyebrow">Informations légales</p>
      <h1 className="section-title">Conditions générales de vente</h1>
      <p className="fine">
        Version du <Todo>date</Todo>. Ce modèle doit être relu par joe (et idéalement un juriste) avant la mise en ligne.
      </p>

      {!billingEnabled() && (
        <p>
          <strong>Elio est gratuit pour le moment.</strong> Les points 2 à 5 ne s&apos;appliqueront que si un abonnement est proposé et que
          tu y souscris.
        </p>
      )}

      <h2>1. Objet</h2>
      <p>
        Les présentes conditions régissent l&apos;abonnement au service Elio, assistant personnel d&apos;organisation accessible par
        l&apos;application et le site, proposé par <Todo>raison sociale de l&apos;exploitant</Todo> (ci-après « nous »).
      </p>

      <h2>2. Essai gratuit</h2>
      <p>
        Chaque nouveau compte bénéficie d&apos;un essai gratuit de {TRIAL_DAYS} jours, sans moyen de paiement. À la fin de l&apos;essai,
        l&apos;assistant n&apos;est plus disponible tant qu&apos;aucun abonnement n&apos;est souscrit ; tes données restent accessibles.
      </p>

      <h2>3. Prix</h2>
      <p>
        L&apos;abonnement coûte {PRICING.monthly.amount} CHF par mois ou {PRICING.yearly.amount} CHF par an, <Todo>TVA comprise ou non</Todo>.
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
      <p>Le traitement de tes données est décrit dans les mentions légales.</p>

      <h2>9. Droit applicable et for</h2>
      <p>
        Les présentes conditions sont soumises au droit suisse. For : <Todo>localité du siège</Todo>, sous réserve des fors impératifs
        prévus en faveur des consommateurs.
      </p>

      <h2>Contact</h2>
      <p>
        <Todo>adresse e-mail de contact</Todo>
      </p>
    </article>
  );
}
