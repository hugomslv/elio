"use client";

/**
 * Une page du tableau n'a pas pu se charger : le plus souvent l'agenda principal (Google, iCloud, Outlook) qui
 * ne répond pas, et todayPlan échoue. La sidebar et « Parle à Elio » restent là ; « Réessayer » relit la page.
 * En production, Next ne transmet pas le message du serveur (seulement un identifiant) : le texte est donc le nôtre.
 */
export default function TableauError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <section className="glass tb-card tb-error" role="alert">
      <p className="tb-eyebrow">Petit souci</p>
      <h1>Cette page ne s&apos;est pas chargée.</h1>
      <p className="tb-empty">
        Une source n&apos;a pas répondu, souvent ton agenda principal. Tes données sont intactes : réessaie dans un instant.
      </p>
      <div>
        <button type="button" className="tb-btn" onClick={() => retry()}>
          Réessayer
        </button>
      </div>
    </section>
  );
}
