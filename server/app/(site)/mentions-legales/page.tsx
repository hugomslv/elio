import type { Metadata } from "next";
import { Todo } from "../_components/Todo";

export const metadata: Metadata = { title: "Mentions légales · Elio" };

export default function LegalNotice() {
  return (
    <article className="section section-narrow legal">
      <p className="eyebrow">Informations légales</p>
      <h1 className="section-title">Mentions légales</h1>

      <h2>Éditeur du site</h2>
      <p>
        <Todo>raison sociale ou nom et prénom de l&apos;exploitant</Todo>
        <br />
        Forme juridique : <Todo>entreprise individuelle, Sàrl…</Todo>
        <br />
        Adresse : <Todo>rue et numéro, NPA, localité, Suisse</Todo>
        <br />
        E-mail : <Todo>adresse de contact</Todo>
        <br />
        Numéro IDE : <Todo>CHE-xxx.xxx.xxx, si inscrit au registre du commerce</Todo>
        <br />
        N° TVA : <Todo>si assujetti</Todo>
      </p>

      <h2>Responsable du contenu</h2>
      <p>
        <Todo>nom et prénom</Todo>
      </p>

      <h2>Hébergement et prestataires</h2>
      <p>
        Le site et l&apos;API sont hébergés par Vercel Inc. Les données des comptes sont stockées chez Supabase. Les paiements sont traités
        par Stripe ; Elio n&apos;a jamais accès aux numéros de carte. La compréhension des messages est assurée par Claude (Anthropic).
      </p>

      <h2>Protection des données</h2>
      <p>
        Les données que tu confies à Elio (agenda, tâches, notes, informations sur tes proches) servent uniquement à faire fonctionner ton
        assistant. Elles ne sont ni vendues ni utilisées à des fins publicitaires. Pour exercer tes droits d&apos;accès, de rectification ou
        de suppression : <Todo>adresse de contact pour la protection des données</Todo>.
      </p>

      <h2>Suppression du compte et conservation des données</h2>
      <p>
        Tu peux supprimer ton compte à tout moment, dans l&apos;app (Réglages, Zone sensible) ou sur la page Mon compte du site. La
        suppression est immédiate et définitive : tâches, notes, fiches et photos, résumés de mails, réglages et historique sont effacés de
        notre base ; l&apos;accès à Google Agenda et Gmail est révoqué chez Google, les accès aux autres agendas (iCloud, Outlook) et aux IA
        branchées sont effacés, et ton abonnement Stripe est annulé.
      </p>
      <p>
        Tant que le compte existe, les données sont gardées pour faire fonctionner ton assistant. Copies de sauvegarde de la base :{" "}
        <Todo>durée de conservation des sauvegardes chez Supabase</Todo>. Factures et données de paiement conservées par Stripe pour nos
        obligations comptables : <Todo>durée légale de conservation, à confirmer</Todo>.
      </p>

      <h2>Propriété intellectuelle</h2>
      <p>Les textes, le nom Elio, le logo et le design de ce site sont protégés. Toute reproduction sans autorisation est interdite.</p>
    </article>
  );
}
