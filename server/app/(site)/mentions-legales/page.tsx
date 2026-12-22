import { pageMetadata } from "@/lib/site";
import { Todo } from "../_components/Todo";

export const metadata = pageMetadata("/mentions-legales", "Mentions légales · Elio");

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
        par Stripe ; Elio n&apos;a jamais accès aux numéros de carte. La compréhension des messages est assurée par Claude (Anthropic). La
        mesure d&apos;audience de ce site passe par PostHog Cloud, dont les serveurs sont dans l&apos;Union européenne.
      </p>

      <h2 id="donnees">Protection des données</h2>
      <p>
        Les données que tu confies à Elio (agenda, tâches, notes, informations sur tes proches) servent uniquement à faire fonctionner ton
        assistant. Elles ne sont ni vendues ni utilisées à des fins publicitaires. Pour exercer tes droits d&apos;accès, de rectification ou
        de suppression : <Todo>adresse de contact pour la protection des données</Todo>.
      </p>

      <h2 id="ia">L&apos;IA qui comprend tes messages</h2>
      <p>
        Dans l&apos;app, Elio envoie à Claude, l&apos;IA d&apos;Anthropic (États-Unis), ce qu&apos;il faut pour te comprendre et te
        répondre : tes messages et tes notes dictées, les textes et les images que tu partages avec Elio, et les éléments utiles de ton
        agenda, de tes tâches, de tes fiches et de tes notes. Si tu relies le Calendrier, les Rappels ou les Contacts de ton iPhone, cela
        comprend les titres et les horaires de tes événements et rappels, et les noms et anniversaires ajoutés à tes fiches. Si tu relies Gmail, tes mails récents sont lus de la même façon. Anthropic
        les traite selon ses propres règles de conservation.
      </p>
      <p>
        L&apos;app te demande ton accord avant tout envoi. Tu peux le retirer à tout moment dans Réglages, IA et confidentialité : Gmail et
        Telegram sont alors coupés, et l&apos;app ne s&apos;ouvre plus tant que tu n&apos;as pas de nouveau accepté.
      </p>

      <h2 id="mesure">Mesure d&apos;audience</h2>
      <p>
        Elle ne concerne que les pages publiques de ce site, jamais ton compte ni l&apos;app. Tant que tu
        n&apos;as pas répondu au bandeau, PostHog mesure la visite sans cookie ni autre stockage dans ton navigateur : pages et sections
        vues, temps passé, défilement, boutons cliqués, questions ouvertes, étapes du formulaire (jamais ton adresse), site de provenance,
        vitesse de la page, type de navigateur, taille d&apos;écran et fuseau horaire. Pour cela, il calcule à partir de ton adresse IP et de ton navigateur une empreinte qui change chaque jour, et ne garde
        pas l&apos;adresse IP avec ces mesures. Si tu refuses, plus rien n&apos;est envoyé à PostHog : seul ton refus est
        retenu dans ton navigateur, pour ne pas te reposer la question.
      </p>
      <p>
        Si tu acceptes, PostHog enregistre un identifiant dans ton navigateur (cookie et stockage local), des cartes de chaleur et un
        enregistrement de ta visite : clics, mouvements, défilement. Ce que tu écris dans les champs est masqué avant l&apos;envoi. Un autre
        cookie retient pendant 90 jours la version de la page d&apos;accueil qui t&apos;est montrée. Tu peux changer d&apos;avis à tout moment
        avec « Cookies et mesure » en bas de page ; nous te redemandons ton choix après six mois. Si ton navigateur envoie « Do Not Track » ou
        « Global Privacy Control », cela vaut un refus.
      </p>
      <p>
        Nous comparons parfois deux versions de la page d&apos;accueil. Sans ton accord, la version est tirée au sort à partir d&apos;une
        empreinte du jour (adresse IP et navigateur, avec une clé secrète) calculée à la volée et jamais conservée.
      </p>

      <h2 id="chat">Discussion avec Elio sur ce site</h2>
      <p>
        Quand tu écris une question à Elio sur la page d&apos;accueil, elle est envoyée avec tes derniers échanges à Claude, l&apos;IA
        d&apos;Anthropic (États-Unis), qui rédige la réponse. Anthropic la traite selon ses propres règles de conservation. De notre côté, nous n&apos;enregistrons ni la
        question ni la réponse, seulement le nombre de réponses par jour. Pour limiter chaque visiteur à
        quelques questions, nous enregistrons une empreinte de ton adresse IP, calculée avec une clé secrète. Elle change chaque jour et est
        effacée ensuite ; l&apos;adresse elle-même n&apos;est pas enregistrée. N&apos;écris rien de privé dans cette discussion.
      </p>

      <h2>Liste d&apos;attente</h2>
      <p>
        Si tu t&apos;inscris, nous gardons ton adresse e-mail, la date et le texte que tu as accepté, le site ou la campagne d&apos;où tu viens
        et, s&apos;il y en a une, la version de la page d&apos;accueil que tu as vue. Ton adresse sert seulement à t&apos;annoncer
        l&apos;ouverture d&apos;Elio. Elle est stockée chez Supabase, n&apos;est ni vendue ni transmise à PostHog, et est effacée sur simple
        demande : <Todo>adresse de contact pour la protection des données</Todo>. Durée de conservation :{" "}
        <Todo>par exemple 12 mois après l&apos;ouverture d&apos;Elio</Todo>.
      </p>

      <h2>Question sur le prix</h2>
      <p>
        Sur la page qui te demande si tu paierais pour Elio, nous comptons les affichages et les réponses avec le prix montré, la raison
        choisie et le site ou la campagne d&apos;où tu viens, sans nom, adresse e-mail ni adresse IP. Si tu as refusé la mesure, l&apos;affichage
        n&apos;est pas compté. Quand plusieurs prix sont comparés, le tien est tiré au sort à partir d&apos;une empreinte du jour calculée à la
        volée et jamais conservée. Si tu laisses ton adresse, elle rejoint la liste d&apos;attente avec le prix que tu as accepté, et peut
        aussi servir à te proposer un essai et à te poser une ou deux questions.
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
