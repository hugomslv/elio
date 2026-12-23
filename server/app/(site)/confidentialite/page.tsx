// Page de confidentialité (Apple 5.1.1(i) et 5.1.2(i), nLPD, RGPD). Chaque phrase décrit ce que fait le code :
// si une donnée, un prestataire ou une durée change, changer cette page et la date de version (lib/legal.ts).
// Si ce qui part à l'IA change, augmenter aussi AI_CONSENT_VERSION (mobile/lib/aiConsentLogic.ts et server/lib/aiConsent-core.ts).

import { billingEnabled } from "@/lib/billing-core";
import { andList, connectors } from "@/lib/connectors";
import { APP } from "@/lib/legal";
import { testedPrices } from "@/lib/price-test";
import { pageMetadata } from "@/lib/site";
import { Info } from "../_components/Info";
import { SiteLink } from "../_components/SiteLink";

export const metadata = pageMetadata(
  "/confidentialite",
  `Confidentialité · ${APP}`,
  `Les données utilisées par l'app ${APP}, pourquoi, chez qui elles vont, combien de temps, et comment les effacer.`,
);

const Out = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer">
    {children}
  </a>
);

export default function Privacy() {
  const on = connectors();
  const agendas = [on.google && "Google Agenda", on.outlook && "Outlook", on.icloud && "iCloud"].filter((x) => x !== false);
  const cut = [on.gmail && "Gmail", on.telegram && "Telegram"].filter((x) => x !== false);
  const linked = [on.google && "Google", on.outlook && "Microsoft", on.telegram && "Telegram"].filter((x) => x !== false);
  return (
    <article className="section section-narrow legal">
      <p className="eyebrow">Tes données</p>
      <h1 className="section-title">Confidentialité</h1>
      <p className="fine">
        Version du <Info k="version" />. Cette page couvre l&apos;app {APP} et ce site.
      </p>

      <h2 id="bref">En bref</h2>
      <ul>
        <li>{APP} utilise tes données pour faire marcher ton assistant. Elles ne sont ni vendues ni utilisées pour de la publicité.</li>
        <li>Pour te comprendre, l&apos;app envoie une partie de tes données à une IA : Claude, de la société Anthropic. Elle te demande ton accord avant.</li>
        <li>L&apos;app ne contient ni publicité ni outil de mesure d&apos;audience. Elle ne demande pas ta position.</li>
        <li>Tu peux supprimer ton compte et tes données à tout moment, dans l&apos;app.</li>
      </ul>

      <h2 id="responsable">Qui est responsable</h2>
      <p>
        <Info k="nom" />, <Info k="adresse" />. Pour toute question ou demande sur tes données : <Info k="email" />.
      </p>

      <h2 id="donnees">Les données de l&apos;app</h2>
      <p>Presque tout vient de toi : ce que tu écris, dis, partages ou relies. Ce que tu ne relies pas n&apos;est pas lu.</p>
      <h3>Ton compte</h3>
      <p>
        Ton adresse e-mail, pour te connecter avec un code, et ton prénom si tu le donnes. Tes réglages : fuseau horaire, heures de lever et de
        coucher, repas, jours de repos, façon de déplacer les tâches et, si tu les donnes, ton pays, ton canton ou ta zone scolaire et si tu étudies.
      </p>
      <h3 id="brief">Ta ville et ton trajet</h3>
      <p>
        Seulement si tu les donnes, dans les Réglages ou en le disant à {APP} : ta ville, avec ses coordonnées (latitude et longitude de la
        ville, pas de ton adresse), et les gares de départ et d&apos;arrivée de ton trajet habituel en train. Ils servent à mettre la météo et
        le train à prendre dans ton brief du matin. Nous les gardons dans ton profil ; efface un champ pour les retirer.
      </p>
      <h3>Ce que tu confies à {APP}</h3>
      <p>
        Tes messages et les réponses, tes tâches, les rendez-vous que tu demandes à {APP}, tes notes, tes projets (dates, lieu, personnes, budget), et tes fiches sur tes proches : nom, anniversaire, lien avec toi, goûts, infos,
        idées, souvenirs, photos et liens. Quand tu ajoutes un lien à une fiche, notre serveur ouvre la page pour en lire le titre et
        l&apos;image.
      </p>
      <p>
        Les fiches parlent d&apos;autres personnes. N&apos;y mets que ce que tu as le droit de garder sur elles, et évite les sujets
        sensibles comme la santé, la religion ou la politique.
      </p>
      <p>
        Les messages que tu demandes à {APP} de préparer : le prénom du destinataire, le jour, l&apos;heure et le texte. {APP} ne les envoie
        pas et ne lit pas tes conversations : ton iPhone te prévient, puis ouvre WhatsApp avec le texte. Si tu choisis le contact dans
        l&apos;app, son numéro reste sur ton iPhone.
      </p>
      <h3>Ta voix</h3>
      <p>
        Quand tu parles, c&apos;est la reconnaissance vocale d&apos;Apple qui écrit le texte. Selon ton iPhone et la langue, le son
        peut être envoyé aux serveurs d&apos;Apple. Notre serveur ne reçoit que le texte, jamais le son. Apple explique ce qu&apos;elle en fait dans{" "}
        <Out href="https://www.apple.com/legal/privacy/data/en/ask-siri-dictation/">Siri, Dictée et confidentialité</Out>.
      </p>
      <h3>Ce que tu partages depuis une autre app</h3>
      <p>
        Le texte, le lien ou les images (trois au plus) que tu envoies avec le bouton Partager. Les images sont lues par l&apos;IA et nous ne
        les enregistrons pas. Le texte lu dessus est gardé avec tes messages.
      </p>
      <h3>Calendrier, Rappels et Contacts de l&apos;iPhone</h3>
      <p>Seulement si tu les relies, et iOS te demande ton autorisation à chaque fois :</p>
      <ul>
        <li>
          <strong>Calendrier</strong> : le titre, le début et la fin de tes événements à heure fixe, de la veille à 90 jours. Ni le lieu, ni
          les notes, ni les invités. Tu peux masquer des agendas. {APP} écrit aussi dans ton calendrier ce que tu lui demandes.
        </li>
        <li>
          <strong>Rappels</strong> : le titre, la date, s&apos;ils sont faits et s&apos;ils se répètent. {APP} peut les cocher.
        </li>
        <li>
          <strong>Contacts</strong> : quand tu les importes, le nom et, s&apos;il est noté, l&apos;anniversaire des contacts que tu coches. Ni
          numéro, ni e-mail, ni adresse.
        </li>
      </ul>
      <h3>Autres comptes que tu peux relier</h3>
      <p>Selon ce que l&apos;app propose, et seulement si tu les relies :</p>
      <ul>
        {agendas.length > 0 && (
          <li>
            <strong>{agendas.join(", ")}</strong> : l&apos;adresse du compte, l&apos;accès à l&apos;agenda (gardé chiffré) et tes
            événements, lus au moment où il en a besoin. {APP} y ajoute, déplace ou supprime ce que tu lui demandes et ce qu&apos;il a
            planifié.
          </li>
        )}
        <li>
          <strong>HyperPlanning et autres liens iCal</strong> : les liens que tu ajoutes (horaire de l&apos;école, Moodle, club…), que nous gardons, et leurs événements, lus à la demande.
        </li>
        {on.gmail && (
          <li>
            <strong>Gmail</strong> : l&apos;expéditeur, l&apos;objet et le texte des mails reçus depuis les 14 jours avant la connexion, hors
            publicités et spam. Nous gardons l&apos;expéditeur, l&apos;objet, un résumé, les colis et les brouillons de réponse, pas le
            texte du mail. Aucune réponse ne part sans que tu la valides.
          </li>
        )}
        {on.telegram && (
          <li>
            <strong>Telegram</strong> : l&apos;identifiant de ta discussion, ton nom d&apos;utilisateur et les messages que tu écris au bot.
          </li>
        )}
      </ul>
      {on.google && (
        <p>
          {APP} utilise ce que Google lui donne seulement pour ces fonctions, selon les{" "}
          <Out href="https://developers.google.com/terms/api-services-user-data-policy">
            règles de Google pour les données d&apos;utilisateurs
          </Out>
          , y compris leurs limites d&apos;usage (« Limited Use »).
        </p>
      )}
      <h3 id="notifications">Notifications</h3>
      <p>Seulement si tu les acceptes. Il y en a deux sortes :</p>
      <ul>
        <li>
          <strong>Envoyées par notre serveur</strong> : le brief du matin, le bilan du soir et les anniversaires. Elles passent par Expo,
          puis par Apple. Leur texte peut contenir tes tâches, tes rendez-vous ou le nom d&apos;un proche. Pour les envoyer, nous gardons un
          identifiant de ton appareil.
        </li>
        <li>
          <strong>Programmées par ton iPhone</strong> : les rappels de la journée (« Hey boss »), avec le titre d&apos;une tâche ou d&apos;un
          rendez-vous, et les messages à envoyer, avec leur texte. Elles ne passent ni par notre serveur, ni par Expo, ni par l&apos;IA. Leurs réglages restent sur ton iPhone. Si tu
          touches « Fait », l&apos;app coche la tâche dans ton compte.
        </li>
      </ul>
      <p>Selon tes réglages d&apos;iPhone, leur texte peut se voir sur l&apos;écran verrouillé.</p>
      <h3>Données techniques</h3>
      <p>
        Pour chaque appel à l&apos;IA, la date, la taille
        et le coût, pour respecter les limites d&apos;usage. Et les journaux de nos hébergeurs, qui peuvent contenir ton adresse IP, la page
        ou la fonction appelée et des messages d&apos;erreur, pour la sécurité et les pannes.
      </p>
      <p>
        Sur ton iPhone, l&apos;app garde ta connexion, la date de ton accord pour l&apos;IA, ses réglages de synchronisation et de
        notifications, et la journée affichée par le widget.
      </p>

      <h2 id="ia">L&apos;IA qui comprend tes messages</h2>
      <p>
        {APP} envoie à Claude, l&apos;IA d&apos;Anthropic, ce qu&apos;il faut pour te comprendre et te répondre. Selon ce que tu fais :
      </p>
      <ul>
        <li>ton message, tes derniers échanges des dernières 24 heures, ton prénom, ton fuseau horaire et les fêtes et vacances scolaires à venir dans ta région ;</li>
        <li>ta ville et ton trajet habituel en train, si tu les as donnés ;</li>
        <li>tes tâches ouvertes, les messages que tu as prévus, les titres et heures de ton agenda des prochains jours, y compris ceux de ton iPhone et tes cours si tu les as reliés ;</li>
        <li>tes projets en cours ou à venir : titre, dates, lieu, personnes et budget estimé ;</li>
        <li>les noms de tes fiches et, si tu poses une question sur tes proches ou tes notes, le contenu des fiches et notes trouvées ;</li>
        <li>le texte d&apos;une note dictée, avec les noms de tes fiches et les titres de tes notes, pour faire les liens ;</li>
        <li>les textes, liens et images que tu partages{on.gmail ? " ;" : "."}</li>
        {on.gmail && <li>tes mails récents, seulement si tu relies Gmail.</li>}
      </ul>
      <p>Les photos de tes fiches et le son de ta voix ne sont pas envoyés à Claude.</p>
      <p>
        <strong>Combien de temps Anthropic les garde.</strong> Anthropic indique effacer automatiquement les demandes et les réponses dans les
        30 jours. Exceptions : si la loi l&apos;exige, ou si un contenu est signalé comme contraire à ses règles d&apos;usage. Il peut alors être
        gardé jusqu&apos;à 2 ans, et les scores de sécurité jusqu&apos;à 7 ans (
        <Out href="https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data">page d&apos;Anthropic</Out>). Ses{" "}
        <Out href="https://www.anthropic.com/legal/commercial-terms">conditions commerciales</Out> lui interdisent d&apos;entraîner ses modèles
        avec ces contenus.
      </p>
      <p>
        <strong>Ton accord.</strong> L&apos;app te le demande avant tout envoi. Pour le retirer : Réglages, IA et confidentialité, « Retirer mon
        accord pour l&apos;IA ». {cut.length > 0 && `${andList(cut)} ${cut.length > 1 ? "sont alors coupés" : "est alors coupé"}. `}L&apos;app ne s&apos;ouvre alors plus tant que tu n&apos;as pas de nouveau
        accepté, car elle ne peut pas te comprendre sans IA. Tes données restent dans ton compte ; pour les effacer, supprime-le. Ce qui a
        déjà été envoyé suit les durées ci-dessus.
      </p>
      <p id="ia-tableau">
        <strong>Sur ordinateur.</strong> Le tableau de bord du site te demande aussi ton accord, une fois pour ton compte, avant le premier
        message envoyé avec « Parle à Elio ». Nous gardons dans ton compte la date de cet accord et la version de cette page que tu as
        acceptée ; sans lui, notre serveur refuse tout message venu du tableau. Pour le retirer : « Retirer mon accord », sous le champ
        « Parle à Elio ». Les messages ne partent alors plus à l&apos;IA depuis le site, et ton accord dans l&apos;app ne change pas. Afficher
        ta journée, ton agenda, tes fiches et tes notes sur le tableau n&apos;envoie rien à l&apos;IA.
      </p>

      <h2 id="pourquoi">Pourquoi nous les utilisons</h2>
      <ul>
        <li>
          <strong>Faire marcher l&apos;app</strong> que tu as demandée : compte, agenda, tâches, notes, fiches, rappels, notifications (exécution du
          contrat).
        </li>
        <li>
          <strong>Avec ton accord</strong> : l&apos;envoi à l&apos;IA, l&apos;accès au calendrier, aux rappels, aux contacts et au micro, les
          notifications, la liste d&apos;attente, les cookies de mesure du site.
        </li>
        <li>
          <strong>Protéger le service</strong> et limiter les abus et les coûts, corriger les pannes, compter les visites du site sans cookie
          (intérêt légitime).
        </li>
      </ul>
      <p>
        Nous ne prenons aucune décision automatique qui aurait un effet juridique sur toi. {APP} place tes tâches tout seul ; tu peux toujours
        les changer.
      </p>

      <h2 id="prestataires">Chez qui vont tes données</h2>
      <p>
        Nous les transmettons seulement aux prestataires nécessaires, pour ce qui est écrit ici.{" "}
        <Info k="protection" />
      </p>
      <ul>
        <li>
          <strong>Supabase</strong> : base de données, photos et connexion. Tes données y sont stockées <Info k="regionBase" />.
        </li>
        <li>
          <strong>Vercel</strong> (États-Unis) : hébergement du site et du serveur par lequel passent tes données.
        </li>
        <li>
          <strong>Anthropic</strong> (Irlande et États-Unis) : l&apos;IA Claude, voir plus haut.
        </li>
        <li>
          <strong>Resend</strong> (États-Unis) : envoi du code de connexion à ton adresse e-mail. Resend garde ces e-mails{" "}
          <Out href="https://resend.com/security/gdpr">30 jours</Out>.
        </li>
        <li>
          <strong>Expo</strong> (États-Unis), puis <strong>Apple</strong> : les notifications envoyées par notre serveur, avec leur
          texte. Expo indique{" "}
          <Out href="https://docs.expo.dev/push-notifications/faq/">ne pas les enregistrer dans une base</Out>.
        </li>
        <li>
          <strong>Apple</strong> : reconnaissance vocale{on.icloud && ", et ton calendrier iCloud si tu le relies"}.
        </li>
        {linked.length > 0 && (
          <li>
            <strong>{linked.join(", ")}</strong> : seulement si tu relies ton compte. Leurs propres règles s&apos;appliquent aussi.
          </li>
        )}
        <li>
          <strong>Le serveur HyperPlanning de ton école et les sites de tes autres liens iCal</strong> : seulement si tu ajoutes ces liens. Nous y lisons leurs événements.
        </li>
        <li>
          <strong>Open-Meteo</strong> (Suisse) : seulement si tu donnes ta ville. Nous lui envoyons le nom de la ville pour la situer, puis
          ses coordonnées pour la météo du jour. Rien qui permette de savoir qui tu es.
        </li>
        <li>
          <strong>transport.opendata.ch</strong> (Suisse) : seulement si tu donnes ton trajet. Nous lui envoyons tes gares de départ et
          d&apos;arrivée, avec le jour et l&apos;heure de ton premier rendez-vous, pour trouver ton train. Rien qui permette de savoir qui tu es.
        </li>
        <li>
          <strong>PostHog</strong> (serveurs dans l&apos;Union européenne) : mesure de ce site, jamais de l&apos;app.
        </li>
        {billingEnabled() && (
          <li>
            <strong>Stripe</strong> : paiement de l&apos;abonnement sur ce site. Nous n&apos;avons jamais accès au numéro de ta carte.
          </li>
        )}
      </ul>
      <p>
        Si tu crées toi-même un accès pour une autre IA (page Mon compte), elle peut lire ta mémoire {APP} : agenda, tâches, fiches, notes et
        résumés. Cet accès expire après 90 jours et tu peux l&apos;effacer avant. Nous pouvons aussi devoir transmettre des données si la loi
        nous y oblige.
      </p>

      <h2 id="etranger">Hors de Suisse</h2>
      <p>
        Une partie de tes données est donc traitée hors de Suisse, surtout aux États-Unis et dans l&apos;Union européenne. Les États-Unis
        n&apos;offrent pas en général le même niveau de protection. Ces transferts s&apos;appuient sur les clauses contractuelles types prévues
        dans les contrats de nos prestataires ou, pour ceux qui y participent, sur le cadre de protection des données entre la Suisse et
        les États-Unis. Tu peux nous demander plus de détails.
      </p>

      <h2 id="duree">Combien de temps</h2>
      <ul>
        <li>
          <strong>Ton compte et son contenu</strong> : tant que le compte existe. Tu peux aussi effacer une fiche (avec ses
          photos et ses souvenirs), une note, une photo ou un souvenir dans l&apos;app. Le nom d&apos;une
          personne effacée peut rester dans tes notes et dans d&apos;autres fiches. Pour effacer un message, écris-nous.
        </li>
        <li>
          <strong>Calendrier de l&apos;iPhone</strong> : la dernière copie seulement, remplacée à chaque synchronisation et effacée quand tu le
          déconnectes.
        </li>
        {on.gmail && (
          <li>
            <strong>Gmail</strong> : résumés, colis et brouillons sont effacés quand tu le déconnectes.
          </li>
        )}
        <li>
          <strong>Sauvegardes de la base</strong> : <Info k="sauvegardes" />. Des données effacées peuvent y rester jusque-là.
        </li>
        <li>
          <strong>Chez les prestataires</strong> : selon leurs propres durées, indiquées plus haut quand elles sont publiques.
        </li>
      </ul>

      <h2 id="suppression">Supprimer ton compte et tes données</h2>
      <p>
        Dans l&apos;app : Réglages, Zone sensible, « Supprimer mon compte », ou le même bouton sur l&apos;écran qui demande ton accord pour
        l&apos;IA. Ou sur ce site, page <SiteLink href="/compte">Mon compte</SiteLink>. C&apos;est
        immédiat et définitif : messages, tâches, notes, fiches, photos, réglages et accès à tes autres comptes sont effacés de notre base, et
        ton adresse est retirée de la liste d&apos;attente.
        {on.google && " L'accès donné par Google est aussi révoqué chez Google quand il répond."}
      </p>
      <p>
        Ce qui n&apos;est pas effacé : les événements déjà écrits dans tes propres agendas (dont l&apos;app Calendrier de l&apos;iPhone)
        {on.telegram && ", les messages dans Telegram"}, et les copies que des
        prestataires gardent pour la durée indiquée plus haut.
      </p>

      <h2 id="droits">Tes droits</h2>
      <p>
        Tu peux demander à voir tes données, à en recevoir une copie, à les corriger, à les effacer, à limiter leur usage ou à t&apos;y
        opposer, et retirer un accord à tout moment. Écris à <Info k="email" />, de préférence depuis l&apos;adresse de ton compte. Nous
        répondons en principe dans les 30 jours, gratuitement.
      </p>
      <p>
        Les accès au calendrier, aux rappels, aux contacts, au micro et aux notifications se coupent aussi dans les Réglages de l&apos;iPhone.
      </p>
      <p>
        Si la réponse ne te convient pas, tu peux t&apos;adresser au{" "}
        <Out href="https://www.edoeb.admin.ch/fr">Préposé fédéral à la protection des données et à la transparence</Out> (PFPDT) ou, si tu vis
        dans l&apos;Union européenne, à l&apos;autorité de ton pays.
      </p>

      <h2 id="securite">Sécurité</h2>
      <p>
        Les échanges avec nos serveurs sont chiffrés. {agendas.length > 0 && `Les accès à tes agendas (${agendas.join(", ")}) sont chiffrés dans la base. `}
        Le lien de ton horaire HyperPlanning et tes autres liens iCal y sont gardés tels quels, sans ce chiffrement. Les photos sont dans un espace privé.
        Les autres données ne sont pas chiffrées de bout en bout : la personne qui exploite {APP} peut techniquement y accéder. Elle n&apos;ouvre
        tes contenus que pour réparer une panne, répondre à ta demande ou respecter la loi.
      </p>

      <h2 id="mesure">Mesure d&apos;audience du site</h2>
      <p>
        Elle ne concerne que des pages publiques de ce site, jamais ton compte, ni l&apos;app, ni cette page. Tant que tu n&apos;as pas répondu au
        bandeau, PostHog mesure la visite sans cookie ni autre stockage dans ton navigateur : pages et sections vues, temps passé,
        défilement, boutons cliqués, questions ouvertes, étapes du formulaire (jamais ton adresse), site de provenance, vitesse de la page,
        type de navigateur, taille d&apos;écran et fuseau horaire. Pour cela, il calcule à partir de ton adresse IP et de ton navigateur une
        empreinte qui change chaque jour, et ne garde pas l&apos;adresse IP avec ces mesures. Si tu refuses, plus rien n&apos;est envoyé à
        PostHog : seul ton refus est retenu dans ton navigateur, pour ne pas te reposer la question.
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

      <h2 id="chat">Discussion sur ce site</h2>
      <p>
        Quand tu écris une question sur la page d&apos;accueil, elle est envoyée avec tes derniers échanges à Claude, qui rédige la réponse.
        Anthropic la garde selon les durées indiquées plus haut. De notre côté, nous n&apos;enregistrons ni la question ni la réponse,
        seulement le nombre de réponses par jour. Pour limiter chaque visiteur à quelques questions, nous enregistrons une empreinte de ton
        adresse IP, calculée avec une clé secrète. Elle change chaque jour et est effacée à la première question d&apos;un jour suivant ;
        l&apos;adresse elle-même n&apos;est pas enregistrée. N&apos;écris rien de privé dans cette discussion.
      </p>

      <h2 id="liste">Liste d&apos;attente</h2>
      <p>
        Si tu t&apos;inscris, nous gardons ton adresse e-mail, la date et le texte que tu as accepté, le site ou la campagne d&apos;où tu viens
        et, s&apos;il y en a une, la version de la page d&apos;accueil que tu as vue. Ton adresse sert seulement à t&apos;annoncer
        l&apos;ouverture. Elle est stockée chez Supabase, n&apos;est ni vendue ni transmise à PostHog, et est effacée sur simple demande à{" "}
        <Info k="email" />. Durée de conservation : <Info k="listeAttente" />.
      </p>

      {testedPrices().length > 0 && (
        <>
          <h2 id="prix">Question sur le prix</h2>
          <p>
            Sur la page qui te demande si tu paierais pour {APP}, nous comptons les affichages et les réponses avec le prix montré, la raison
            choisie et le site ou la campagne d&apos;où tu viens, sans nom, adresse e-mail ni adresse IP. Si tu as refusé la mesure, l&apos;affichage
            n&apos;est pas compté. Quand plusieurs prix sont comparés, le tien est tiré au sort à partir d&apos;une empreinte du jour calculée à la
            volée et jamais conservée. Si tu laisses ton adresse, elle rejoint la liste d&apos;attente avec le prix que tu as accepté, et peut
            aussi servir à te proposer un essai et à te poser une ou deux questions.
          </p>
        </>
      )}

      <h2 id="changements">Changements</h2>
      <p>
        Si cette page change, la date en haut change aussi. Si nous envoyons d&apos;autres données à l&apos;IA, ou à une autre société, l&apos;app
        te redemande ton accord avant.
      </p>
    </article>
  );
}
