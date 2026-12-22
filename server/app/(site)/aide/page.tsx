import { APP } from "@/lib/legal";
import { pageMetadata } from "@/lib/site";
import { Info } from "../_components/Info";
import { SiteLink } from "../_components/SiteLink";

/** Adresse de support demandée par Apple (App Review 1.5) : un moyen simple de nous écrire, et les questions courantes. */
export const metadata = pageMetadata("/aide", `Aide · ${APP}`, `Une question ou un problème avec ${APP} ? Contact et réponses aux questions courantes.`);

export default function Help() {
  return (
    <article className="section section-narrow legal">
      <p className="eyebrow">Aide</p>
      <h1 className="section-title">Un problème, une question ?</h1>
      <p>
        Écris à <Info k="email" />. Dis ce que tu voulais faire et ce qui s&apos;est passé, avec une capture d&apos;écran si tu peux. Cache ce qui
        est privé.
      </p>

      <h2 id="code">Je ne reçois pas le code de connexion</h2>
      <p>
        Vérifie l&apos;adresse et regarde dans les courriers indésirables. Attends une minute, puis redemande un code. Utilise toujours le
        dernier code reçu.
      </p>

      <h2 id="agenda">{APP} ne voit pas mes rendez-vous</h2>
      <p>
        Dans Réglages, vérifie que ton agenda est connecté. Pour le Calendrier de l&apos;iPhone, regarde aussi que l&apos;accès complet est
        autorisé dans les Réglages de l&apos;iPhone. Il se met à jour quand tu ouvres l&apos;app. Les événements sur toute la journée et
        ceux marqués « disponible » ne bloquent pas ton horaire.
      </p>

      <h2 id="micro">{APP} ne m&apos;entend pas</h2>
      <p>
        Dans les Réglages de l&apos;iPhone, autorise le micro et la reconnaissance vocale pour {APP}. Tu peux toujours écrire à la place.
      </p>

      <h2 id="notifications">Je ne reçois pas de notifications</h2>
      <p>Dans l&apos;app : Réglages, Notifications. Si elles sont bloquées, autorise-les dans les Réglages de l&apos;iPhone.</p>

      <h2 id="erreur">{APP} a mal compris</h2>
      <p>
        {APP} utilise une IA, elle peut se tromper. Dis-lui de corriger, par exemple « non, plutôt jeudi à 15 h », ou change-le toi-même. Vérifie
        toujours un rendez-vous important. Si une réponse te choque ou te semble dangereuse, écris-nous.
      </p>

      <h2 id="ia">Je ne veux plus que mes données aillent à l&apos;IA</h2>
      <p>
        Réglages, IA et confidentialité, « Retirer mon accord pour l&apos;IA ». L&apos;app ne marche pas sans IA : elle te redemandera ton accord
        à l&apos;ouverture. Les détails sont dans la <SiteLink href="/confidentialite#ia">page de confidentialité</SiteLink>.
      </p>

      <h2 id="supprimer">Supprimer mon compte</h2>
      <p>
        Dans l&apos;app : Réglages, tout en bas, Zone sensible, « Supprimer mon compte », puis tape SUPPRIMER. Tout est effacé tout de suite et
        pour de bon. Tu n&apos;as plus l&apos;app ? Connecte-toi sur <SiteLink href="/compte">Mon compte</SiteLink> et fais-le là, ou écris-nous depuis
        l&apos;adresse de ton compte.
      </p>
    </article>
  );
}
