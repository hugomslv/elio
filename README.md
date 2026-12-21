# Elio

Ton assistant de la vie de tous les jours. Tu lui parles en vrac, il remplit et recale ton agenda,
t'envoie ta to-do chaque matin, et se souvient de tout sur les gens de ta vie.

## Ce qui est là

| Dossier | Contenu |
| --- | --- |
| `server/` | Le cerveau d'Elio : API Next.js (Vercel), planificateur, Claude, Google Agenda, HyperPlanning, notifications, routines du matin et du soir |
| `server/supabase/migrations/ (dans l'ordre)` | La base de données, multi-utilisateur |
| `server/tests/` | Tests du planificateur, des routines et du reste (`npm test`) |
| `mobile/` | L'app iPhone (Expo, React Native) : connexion, introduction, Aujourd'hui, Courrier, parler à Elio, Personnes, Notes et graphe |

## Comment Elio décide

1. **Claude** lit ton message et le transforme en actions précises (rendez-vous, tâche, info sur une personne, note, question). Modèle par défaut : Claude Haiku 5.5, environ 0,1 centime par message.
2. **Le planificateur** (`server/lib/planner.ts`, sans IA) calcule les créneaux libres et déplace les tâches flexibles. Les éléments fixes (cours, gym, rendez-vous) ne bougent jamais.
3. **Les routines** tournent seules, à l'heure choisie par chacun dans son fuseau (`morningTime`, `eveningTime`, 7 h et 21 h par défaut) : to-do du matin avec les rappels d'anniversaire (J-14 et jour J), bilan et report le soir.

## Lancer en local

```bash
cd server
npm install
cp .env.example .env.local   # puis remplir les valeurs
npm test
npm run dev
```

## App mobile

L'app se teste sur ton iPhone avec **Expo Go**, sans licence Apple ni câble.

1. Sur l'iPhone, installe **Expo Go** depuis l'App Store.
2. Sur le Mac (même Wi-Fi que l'iPhone) :

   ```bash
   cd mobile
   npm install
   cp .env.example .env   # puis remplir l'URL de l'API et les clés Supabase publiques
   npx expo start
   ```

3. Scanne le QR code affiché dans le terminal avec l'appareil photo de l'iPhone : l'app s'ouvre dans Expo Go.
   Chaque sauvegarde de code se recharge instantanément sur le téléphone.

Pour viser le serveur lancé en local (`npm run dev` dans `server/`), mets dans `EXPO_PUBLIC_API_URL`
l'adresse IP du Mac sur le Wi-Fi (ex. `http://192.168.1.20:3000`), pas `localhost`.
Si le réseau bloque la connexion, `npx expo start --tunnel` passe par Internet.

Commandes utiles dans `mobile/` : `npm test` (tests de la logique pure), `npm run typecheck`,
`npm run icons` (régénère l'icône et le splash dans `assets/`).

### Notifications sur l'iPhone

La to-do du matin, le bilan du soir et les anniversaires arrivent comme de vraies notifications.
Après la connexion, l'app montre un écran « Elio t'envoie ta journée chaque matin » puis la demande d'iOS.

1. Une seule fois, dans `mobile/` : `npx eas-cli@latest login` (compte gratuit expo.dev) puis
   `npx eas-cli@latest init`. Cela écrit `extra.eas.projectId` dans `app.json` : sans lui, pas de jeton.
2. Coller `server/supabase/migrations/008_expo_push.sql` dans Supabase.
3. Avec Expo Go sur iPhone, les notifications marchent ; sur Android, il faut une development build.
   Le simulateur iOS n'a pas de jeton : l'app continue simplement sans notifications.
4. Pour l'App Store (licence Apple requise), `eas build` crée la clé APNs et la confie à Expo.
   Si tu actives « Enhanced security for push notifications » sur expo.dev, ajoute `EXPO_ACCESS_TOKEN` sur Vercel.

## Mise en ligne

1. Supabase : créer un projet, coller `server/supabase/migrations/ (dans l'ordre)` dans SQL Editor, activer la connexion par e-mail (code à 6 chiffres).
2. Vercel : importer le repo, dossier racine `server`, ajouter les variables de `.env.example`.
3. Google Cloud : créer un client OAuth « Web application » avec l'URI de redirection `https://<domaine>/api/google/callback`, activer Google Calendar API.
4. Routines : voir ci-dessous.

## Routines du matin et du soir

Un « tick » passe toutes les 15 minutes : `GET /api/cron/tick` avec l'en-tête `Authorization: Bearer <CRON_SECRET>`.
Pour chaque utilisateur connecté à Google, il lance la to-do du matin (et les anniversaires) et le bilan du soir
dès que l'heure choisie est passée dans son fuseau (`profiles.timezone`). Si un tick est manqué, la routine est
rattrapée pendant 3 heures, jamais au-delà. La table `routine_runs` (migration `006_routine_runs.sql`) garantit
un seul envoi par routine et par jour local, même si deux ticks se chevauchent.

Le plan Vercel **Hobby** n'accepte que des crons quotidiens (un `*/15` fait échouer le déploiement). Le tick est donc
appelé gratuitement par GitHub Actions (`.github/workflows/tick.yml`) :

1. Choisis une longue valeur aléatoire (`openssl rand -hex 32`) et mets-la dans `CRON_SECRET` sur Vercel.
2. Sur GitHub : Settings > Secrets and variables > Actions > New repository secret :
   `ELIO_API_URL` (ex. `https://elio.vercel.app`, sans `/` final) et `CRON_SECRET` (la même valeur).
3. Onglet Actions > « Tick des routines » > Run workflow pour tester tout de suite.

GitHub ne garantit pas l'heure exacte des workflows planifiés (souvent quelques minutes de retard, parfois plus) :
c'est la raison de la fenêtre de rattrapage. Sur un repo public, GitHub met aussi en pause les workflows planifiés
après 60 jours sans activité dans le repo : il suffit alors de les réactiver dans l'onglet Actions. Sur le plan Vercel Pro, on peut remplacer le workflow par
`"crons": [{ "path": "/api/cron/tick", "schedule": "*/15 * * * *" }]` dans `server/vercel.json`.

Les anciennes routes `/api/cron/morning`, `/api/cron/evening` et `/api/cron/birthdays` (même secret) lancent
une routine tout de suite pour tout le monde, à la main, sans tenir compte de l'heure choisie.

## Gmail (courrier, colis, réponses)

Elio lit les nouveaux mails à chaque tick (toutes les 15 min) : rendez-vous dans l'agenda, tâches placées par le planificateur,
infos dans les fiches et les notes, **colis à venir** (Galaxus, Zalando, Amazon, La Poste, DHL, DPD, UPS, Planzer…) avec un rappel
la veille au soir et le jour de livraison, une ligne « Courrier » dans la to-do du matin, et des **brouillons de réponse**.
Rien n'est envoyé sans un tap de confirmation dans l'app (`POST /api/mail/drafts/[id]/send`, seul endroit qui envoie).

- **Scopes** : `gmail.readonly` (lecture) et `gmail.send` (envoi d'une réponse validée), demandés en autorisation incrémentale
  (`include_granted_scopes`) : ceux qui ont déjà relié Google Agenda gardent leur accès et ne voient que la nouvelle demande.
  Pas de `gmail.compose` ni `gmail.modify` : les brouillons restent dans Elio et rien n'est modifié dans la boîte.
- **Scopes restreints** : `gmail.readonly` est un scope *restreint* chez Google (`gmail.send` est *sensible*). Avant d'ouvrir à tout le
  monde, il faut la vérification de l'app par Google **et** un audit de sécurité annuel (CASA) puisque les données passent par nos serveurs.
  Tant que l'écran de consentement est en mode **Test**, seuls les testeurs ajoutés (100 au maximum) peuvent se connecter, et leur accès
  expire au bout de 7 jours (il faut alors reconnecter Gmail).
- **Mise en place** (Google Cloud, même projet que l'agenda) :
  1. APIs & Services > Library : activer **Gmail API**.
  2. OAuth consent screen (Google Auth Platform) > Data access : ajouter `.../auth/gmail.readonly` et `.../auth/gmail.send`.
  3. Audience : ajouter les adresses Gmail des testeurs.
  4. Supabase : exécuter `server/supabase/migrations/009_mail.sql`.
- **Synchro** : incrémentale par `historyId` ; premier import limité aux 14 derniers jours ; promotions, réseaux sociaux, spam,
  corbeille et mails envoyés ignorés sans appel à Claude. Au plus 8 mails lus par compte et par tick, avec une pause entre deux.
  Chaque mail est inscrit puis réservé avant d'être lu (`mail_messages`, contrainte unique) : jamais traité deux fois ; 3 essais au plus.
  Le coût de Claude (Haiku, `kind = 'mail'`) compte dans le plafond mensuel : au-delà, les mails attendent le mois suivant.
- **Couper Gmail** : Réglages > Courrier > Couper Gmail (`DELETE /api/google/gmail`) arrête la lecture et efface résumés, colis et
  brouillons. Google ne sait pas retirer une partie des scopes d'un jeton : l'agenda reste relié ; pour retirer aussi l'accord Gmail chez
  Google, passer par myaccount.google.com (Sécurité > Applications tierces) ou « Déconnecter Google ».

## Abonnements

Elio se vend sur le site (pas via l'App Store pour l'instant) : essai gratuit de 7 jours sans carte, puis abonnement Stripe.
Sans essai ni abonnement, `POST /api/message` répond `402` avec un message et l'URL de `/prix` ; la lecture (tâches, personnes) reste ouverte.
Les montants affichés sont dans `server/lib/billing-core.ts` (`PRICING`, à garder alignés avec les prix Stripe).

1. **Produit et prix** : Stripe > Catalogue de produits > Créer un produit « Elio ». Ajoute un prix récurrent **mensuel en CHF** (8 CHF)
   et, si tu veux l'offre annuelle, un prix **annuel en CHF** (80 CHF). Copie leurs ID (`price_...`) dans `STRIPE_PRICE_MONTHLY` et `STRIPE_PRICE_YEARLY`.
   Ne mets pas d'essai sur le prix : l'essai est géré par Elio (s'abonner pendant l'essai repousse le premier paiement à sa fin).
2. **Clés** : Développeurs > Clés API, copie la clé secrète dans `STRIPE_SECRET_KEY` (commence en mode test).
3. **Webhook** : Développeurs > Webhooks > Ajouter une destination, URL `https://<domaine>/api/stripe/webhook`, événements à cocher :
   - `checkout.session.completed`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.payment_failed`

   Copie la clé de signature (`whsec_...`) dans `STRIPE_WEBHOOK_SECRET`.
4. **Portail client** : Paramètres > Billing > Portail client, active-le (résiliation, changement de carte, factures, passage mensuel/annuel).
5. **TWINT** : Paramètres > Moyens de paiement, demande l'activation de TWINT (il faut un site public avec mentions légales et CGV complètes).
   Checkout propose carte + TWINT dès qu'il est activé, la carte seule avant.
6. **Supabase** : exécute `server/supabase/migrations/002_billing.sql`.

En local : `stripe listen --forward-to localhost:3000/api/stripe/webhook` donne un `whsec_...` de test, et la carte `4242 4242 4242 4242` simule un paiement.
