# Page d'accueil : mesure, test A/B, liste d'attente, référencement

Tout est éteint par défaut. Une variable d'environnement allume chaque brique (Vercel > Settings > Environment Variables,
puis **redéployer** : les variables `NEXT_PUBLIC_` sont lues au build).

| Variable | Effet |
| --- | --- |
| `NEXT_PUBLIC_POSTHOG_KEY` | Mesure d'audience, bandeau de consentement, lien « Cookies et mesure » en pied de page |
| `NEXT_PUBLIC_WAITLIST=1` | Affiche la liste d'attente et ouvre `POST /api/waitlist` (coller d'abord `015_waitlist.sql` dans Supabase) |
| `SITE_CHAT_DAILY_LIMIT=100` | On peut écrire à Elio dans le petit chat, Claude répond (coller d'abord `017_site_chat.sql`). Pas besoin de rebuild, un redéploiement suffit |
| `NEXT_PUBLIC_APP_LINK` | Lien App Store ou invitation publique TestFlight : la page passe à « disponible » |
| `LANDING_EXPERIMENT=1` | Lance le test A/B. Les deux versions sont prêtes |
| `LANDING_AB_SALT` | `openssl rand -hex 32`. Sans elle, le test reste éteint. Ne pas la changer pendant un test |
| `NEXT_PUBLIC_SITE_URL` | Doit être le vrai domaine : adresses canoniques, sitemap et image de partage en dépendent |

## Comptes à créer

1. **PostHog Cloud, région UE** (eu.posthog.com). Copier la Project API key (`phc_...`), puis dans les réglages du projet :
   - Web analytics : activer **Enable cookieless tracking**. Sans ça, PostHog jette tout ce qui est mesuré avant consentement.
   - Session replay : activer. Le code masque déjà tous les champs.
   - Autocapture et heatmaps : activer. Dans Heatmap capture URLs, lister `/` et `/prix` (3 adresses au plus sur le plan gratuit).
   - IP : vérifier que la suppression des adresses IP est active (c'est le défaut pour une organisation UE).
   - Signer le DPA proposé par PostHog.
2. **Google Search Console** et **Bing Webmaster Tools** : ajouter le domaine et envoyer `/sitemap.xml`. Bing alimente aussi des moteurs IA.

À faire relire avant la mise en ligne : le texte du bandeau et les pages légales (`[À compléter]` : tout se remplit dans `server/lib/legal.ts`), surtout la mesure sans cookie
qui tourne avant la réponse au bandeau. Mettre une vraie adresse de contact avant d'ouvrir la liste d'attente.

## Elio sur la page

Le code est dans `server/app/(landing)/`. Tout le reste du site garde `server/app/(site)/`.

- **Intro** (`Intro.tsx`, déroulé dans `landing.css`) : en CSS, elle se termine donc même sans JavaScript. Elle ne joue pas au rechargement,
  au retour arrière, avec une ancre, depuis une autre page du site, ni si le visiteur a demandé moins d'animations. Toucher, défiler ou
  appuyer sur une touche la passe.
- **Elio** (`Companion.tsx`, calculs testés dans `lib/companion.ts`) : il se pose sur le `<Perch />` le mieux placé à l'écran, sinon il
  attend en bas à droite. Pour lui donner un nouvel arrêt, poser un `<Perch />` dans la page ; sa largeur en CSS donne la taille d'Elio.
- **Ce qu'il dit** : `lib/elio-lines.ts`. Une section a une ou deux phrases. Le petit chat propose les questions de la FAQ avec des réponses
  écrites à l'avance, qui ne coûtent rien. Changer une réponse de la FAQ demande de relire celle d'Elio.
- **Images de l'app** : `server/public/landing/*.webp`, 780 × 1688, avec des prénoms de démonstration. À refaire quand l'app change.

## Les questions libres (IA)

Avec `SITE_CHAT_DAILY_LIMIT`, un champ apparaît dans le petit chat. `POST /api/elio` envoie la question et les trois derniers échanges à
Claude Haiku 5.5, avec comme seule source le contenu de `/llms.txt` : corriger `lib/site.ts` corrige aussi Elio. Consignes : `lib/site-chat-core.ts`.

- **Dépense** : `SITE_CHAT_DAILY_LIMIT` est le nombre de réponses par jour pour tout le site, compté dans Supabase (`site_chat_days`).
  Une réponse longue avec un historique plein coûte environ 0,001 $ (3 500 jetons lus, 1 024 écrits), donc 100 par jour font environ 3 $ par mois. Base
  injoignable : aucune réponse, pour que le plafond tienne toujours. Changer de modèle dans `app/api/elio/route.ts` change ce calcul.
- **Par visiteur** : 3 questions par jour et par adresse IP (`VISITOR_LIMIT` dans `lib/site-chat-form.ts`), comptées dans
  `site_chat_visitors`. Des visiteurs derrière le même Wi-Fi ou le même opérateur mobile partagent ces 3 questions. Limite atteinte :
  le champ disparaît, les questions proposées restent.
- **Vie privée** : ni la question ni la réponse ne sont enregistrées ou journalisées, et elles sont masquées dans les enregistrements PostHog.
  L'IP n'est pas stockée : une empreinte à clé secrète la remplace, effacée à la première question d'un jour suivant.
- **Éteindre** : `SITE_CHAT_DAILY_LIMIT=0`, puis redéployer.

Réponses par jour : `select * from site_chat_days order by day desc;`

## Le jour où l'app est disponible

Mettre le lien dans `NEXT_PUBLIC_APP_LINK` et redéployer. Deux formats sont acceptés, tout autre lien est ignoré (`lib/app-link.ts`) :
`https://apps.apple.com/ch/app/elio/id123456789` (App Store) et `https://testflight.apple.com/join/XXXXXXXX` (bêta publique).

La page change alors toute seule : bouton d'installation en haut, en bas, dans l'en-tête et dans le chat d'Elio ; QR code sur ordinateur ;
bandeau App Store de Safari ; phrases d'Elio, FAQ, données structurées et `llms.txt`. Le formulaire de liste d'attente disparaît de la page.
Laisser `NEXT_PUBLIC_WAITLIST=1` tant que le prix n'est pas décidé : c'est aussi ce qui cache le lien « Prix ».
Le but du test A/B devient `clic_bouton` avec un `emplacement` qui commence par `telecharger_`. Ne pas changer d'état pendant un test.

## Ce qui est mesuré, et quand

Pages suivies : `/`, `/prix`, `/mentions-legales`, `/cgv`. Jamais `/confidentialite` ni `/aide` (ouvertes depuis l'app), `/compte`, `/login`, `/merci`, l'API ni l'app.

| Situation | Stockage chez le visiteur | Ce qui part |
| --- | --- | --- |
| Pas de réponse au bandeau | Rien | Événements ci-dessous, sans cookie. PostHog reconnaît le visiteur avec une empreinte du jour |
| « Refuser », Do Not Track ou Global Privacy Control | Le refus seulement (rien si c'est le navigateur qui refuse) | Rien. PostHog n'est pas chargé |
| « Accepter » | Cookie et stockage PostHog, `elio_variante` (90 jours) | En plus : clics automatiques, cartes de chaleur, enregistrements |

Sur la page d'accueil, le bandeau s'affiche au premier défilement, pour ne pas cacher le formulaire sur un petit téléphone.
Le choix est redemandé après six mois. Un identifiant sans cookie change chaque jour : le nombre de visiteurs uniques sur une semaine
ou un mois est donc surestimé.

## Événements

Noms et types : `server/lib/analytics-events.ts`.

| Événement | Propriétés | Quand |
| --- | --- | --- |
| `exposition_landing` | `variante` | Page d'accueil affichée, expérience allumée |
| `section_vue` | `section` | Première fois que la section occupe la moitié de l'écran (ou est visible à moitié) |
| `section_temps` | `section`, `secondes`, `page` | En quittant la page ou l'onglet. Faire la **somme** |
| `defilement` | `pourcentage` : 25, 50, 75, 100 | Une fois par palier et par page |
| `clic_bouton` | `emplacement` | Clic sur un bouton principal |
| `formulaire_debut` | `emplacement` | Premier focus dans le formulaire |
| `inscription_reussie` | `emplacement` | Réponse positive (aussi si l'adresse était déjà inscrite) |
| `inscription_erreur` | `emplacement`, `raison` : invalide, debit, serveur, reseau | Échec après envoi |
| `faq_ouverte` | `question` (identifiant court) | Ouverture d'une question |
| `intro` | `fin` : vue, passee | L'animation d'entrée va au bout, ou le visiteur la passe d'un geste |
| `elio_ouvert` | | Elio est touché, le petit chat s'ouvre |
| `elio_question` | `question` (même identifiant que la FAQ, ou `libre`) | Question choisie ou écrite dans le petit chat. Le texte écrit n'est jamais envoyé |
| `$pageview`, `$pageleave`, `$web_vitals` | celles de PostHog | Automatique |

Ajoutées à tous : `variante`, `source`, `utm_*`, `consentement` (`sans_reponse`, `refuse`, `accepte`) et, pendant l'expérience,
`$feature/landing-ab`. Les e-mails, les paramètres d'adresse autres que les UTM et les identifiants publicitaires (`ttclid`...) sont
retirés avant l'envoi (`prepareEvent`), et de la barre d'adresse avant tout enregistrement (`safeLocation`).

Lien à mettre sur TikTok : `https://<domaine>/?utm_source=tiktok&utm_medium=bio` (changer `utm_campaign` par vidéo ou campagne).

## Tableaux de bord à créer dans PostHog

1. **Vue d'ensemble** : visiteurs par jour, par `source` ; taux d'inscription (`$pageview` sur `/` puis `inscription_reussie`).
2. **Entonnoir** : `$pageview` > `section_vue` (liste_attente) > `formulaire_debut` > `inscription_reussie`, réparti par `source`.
3. **Où les gens regardent** : somme de `secondes` de `section_temps` par `section` ; `defilement` par `pourcentage` ; cartes de chaleur de `/`.
4. **Boutons et questions** : `clic_bouton` par `emplacement`, `faq_ouverte` par `question`.
5. **Problèmes** : `inscription_erreur` par `raison`, Web Vitals sur mobile.

## Test A/B

Le serveur choisit la version avant le rendu : moitié-moitié, à partir d'une empreinte du jour (IP, navigateur, sel) qui n'est jamais
stockée. Après consentement, un cookie garde la même version. `?v=a` et `?v=b` forcent une version pour l'aperçu, même test éteint, et
n'envoient aucune statistique. Les robots voient toujours A.

A (« la démo ») et B (« la tête pleine ») ne diffèrent que par le haut de page, la première phrase d'Elio et l'écran montré dans
« Ta to-do ». L'intro est la même des deux côtés, elle ne fausse donc pas la comparaison. En revanche elle retarde tout le monde de
4,7 secondes : surveiller la part de `intro` = passee et les départs (`$pageleave`) avant `section_vue` (comment).

### Dans PostHog

Les expériences acceptent une attribution faite par nous ([doc](https://posthog.com/docs/experiments/running-experiments-without-feature-flags)) :

1. Nouvelle expérience, clé `landing-ab`, variantes `a` et `b`. `a` en premier : sans variante « control », PostHog prend la première comme référence.
2. Exposure event : **Custom event**, `exposition_landing`.
3. Mesure principale : entonnoir vers `inscription_reussie`. En secondaire : `clic_bouton`, `defilement` à 75.
4. Lancer l'expérience, puis mettre `LANDING_EXPERIMENT=1` et redéployer.

Sans l'outil Expériences, un entonnoir `exposition_landing` > `inscription_reussie` réparti par `variante` donne la même comparaison.
Contrôle indépendant de PostHog, dans Supabase :

```sql
select variant, count(*) from waitlist where variant is not null group by variant;
```

### Biais à connaître

- Un visiteur qui clique « Accepter » reçoit un nouvel identifiant PostHog. Il est compté deux fois dans les expositions, ce qui baisse un
  peu le taux affiché. L'effet touche A et B pareil seulement si le taux d'acceptation est le même : le comparer aussi
  (`consentement` par `variante`). Ses sections déjà vues restent sur l'ancien identifiant.
- Ceux qui refusent ne sont pas mesurés du tout. La requête SQL ci-dessus, elle, compte leurs inscriptions.
- Le tirage suit l'IP et le navigateur : des iPhone identiques sur le Wi-Fi d'une école voient tous la même version ce jour-là. Prévoir
  plus de jours et plus de visiteurs que le tableau, et ne pas conclure sur une seule école ou une seule vidéo.
- Sans consentement, quelqu'un qui revient le lendemain peut voir l'autre version et compter comme un nouveau visiteur.

### Combien de visiteurs

Ordre de grandeur **par version**, pour 95 % de confiance et 80 % de puissance (n ≈ 16 × p(1 − p) / écart²) :

| Taux d'inscription de A | Écart à détecter | Visiteurs par version |
| --- | --- | --- |
| 5 % | 5 → 7,5 % | 1 500 |
| 5 % | 5 → 6,5 % | 3 900 |
| 10 % | 10 → 15 % | 700 |
| 10 % | 10 → 13 % | 1 800 |

Fixer ce nombre avant de lancer et ne pas conclure avant de l'avoir atteint. Laisser tourner au moins deux semaines entières (la semaine
et le week-end ne se ressemblent pas). Avec moins de 1 000 visites au total, mieux vaut regarder les enregistrements et les cartes de chaleur.

## Liste d'attente

Table `waitlist`, lisible seulement par le serveur et le tableau de bord Supabase. L'adresse est unique sans tenir compte des majuscules, et la
réponse est la même si elle existe déjà. Le texte de consentement accepté est enregistré avec chaque inscription : pour le changer, ajouter une
version dans `server/lib/waitlist-form.ts`, ne pas modifier l'ancienne.

- Pas de confirmation par e-mail : une adresse peut avoir été inscrite par quelqu'un d'autre. Prévoir un lien de désinscription dans l'annonce.
- La limite (20 essais par 10 minutes et par IP) est en mémoire, propre à chaque instance Vercel. En cas d'abus, ajouter une règle de
  limitation sur `/api/waitlist` dans Vercel > Firewall.
- Effacer quelqu'un : `delete from waitlist where lower(email) = lower('...');`

## Référencement

- `/robots.txt` : tout est ouvert, sauf `/api`, `/compte` et `/login`. Les robots de recherche IA sont nommés un par un. Les robots
  d'entraînement (GPTBot, ClaudeBot...) suivent la règle générale, donc autorisés : à changer dans `server/app/robots.ts` si ce n'est pas voulu.
- Indexée pour l'instant : `/` seulement. `/prix` est en noindex jusqu'à ce que le prix soit décidé. Les pages légales et `/aide`
  s'ajoutent toutes seules quand `server/lib/legal.ts` est rempli (`INDEXED_PAGES` dans `server/lib/site.ts`).
- `/sitemap.xml`, `/llms.txt`, `/opengraph-image`.
- Contenu, questions fréquentes et données structurées : `server/lib/site.ts`. La FAQ affichée et le JSON-LD viennent de la même liste.
- `homeJsonLd()` et `llmsTxt()` disent si l'app est disponible d'après `NEXT_PUBLIC_APP_LINK`.
