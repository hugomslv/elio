# Mettre Elio en ligne et l'avoir sur ton iPhone

Ce guide part de zéro : aucun compte créé, rien en ligne. Suis les étapes dans l'ordre, c'est le chemin le plus court.
Chaque étape dit où cliquer, quoi copier, où le coller, ce que ça coûte et combien de temps ça prend (estimation).

Deux voies pour l'iPhone, à choisir à l'étape 8 :

| | Voie A : Expo Go | Voie B : vraie app (TestFlight) |
| --- | --- | --- |
| Prix | gratuit | 99 USD par an (Apple Developer Program) |
| Délai | 10 min après le serveur | 1 à 3 jours (validation Apple), puis 30 min |
| Icône Elio sur l'écran d'accueil | non, Elio s'ouvre dans Expo Go | oui |
| Notifications (to-do du matin, bilan du soir) | oui sur iPhone, après `eas init` (9.2 ; Expo Go ne les a plus sur Android depuis le SDK 53) | oui |
| Bouton Partager d'iOS vers Elio (à venir, ELIO-12/19) | non | oui |
| Parler à Elio à voix haute (dictée dans la mascotte, ELIO-34) | non : micro du clavier iPhone | oui |
| Le Mac doit rester allumé | oui, l'app est servie par le Mac | non |

Conseil : commence par la voie A pour essayer tout de suite, et lance l'inscription Apple (étape 9.1) en parallèle, car
c'est elle qui prend le plus de temps.

> **Attention, date limite de la voie A.** Expo Go sur l'App Store suit le dernier SDK d'Expo. Il est sur le SDK 58
> (celui d'Elio) jusqu'à début janvier 2027, puis passe au SDK 59 : Elio ne s'ouvrira alors plus dans Expo Go tant que
> l'app n'est pas mise à jour vers le SDK 59. La voie B n'est pas concernée.

## Ce que ça coûte, en résumé

| Service | Pour quoi | Prix pour tester |
| --- | --- | --- |
| GitHub | le code, et l'horloge des routines | gratuit (repo privé : environ 6 USD des 12 USD offerts par mois, voir étape 6) |
| Supabase | base de données et connexion par code | gratuit (2 projets, mis en pause après 1 semaine sans activité) |
| Resend | envoi des e-mails de code de connexion | gratuit (100 e-mails par jour) |
| Vercel | le serveur d'Elio | gratuit sur Hobby, **réservé à un usage non commercial** : passer à Pro (20 USD par mois) avant de vendre |
| Anthropic (Claude) | comprendre tes messages | crédits prépayés, environ 0,1 centime par message |
| Google Cloud | Google Agenda (Gmail plus tard) | gratuit |
| Stripe | abonnements | pas d'abonnement : 2,9 % + 0,30 CHF par paiement carte suisse, 1,9 % + 0,30 CHF par TWINT |
| Expo | construire l'app iPhone | gratuit (15 builds iOS par mois, file d'attente lente) |
| Apple Developer Program | voie B seulement | 99 USD par an (affiché en CHF à l'inscription) |

## 0. Préparer le Mac (15 min, gratuit)

1. Installe **Node.js LTS** (version 22.18 ou plus récente) depuis nodejs.org, bouton « LTS ».
2. Ouvre le Terminal et vérifie : `node --version`.
3. Récupère le code, **avant** de passer le repo en privé (étape 1) : tant qu'il est public, aucun mot de passe n'est demandé.

   ```bash
   git clone https://github.com/hugomslv/elio.git
   cd elio
   ```

   Si le repo est déjà privé, le plus simple est **GitHub Desktop** (desktop.github.com) : connecte-toi avec ton compte
   GitHub, puis **File** > **Clone repository** > `hugomslv/elio`.

Toutes les commandes de ce guide se lancent depuis ce dossier `elio`.

## 1. GitHub : passer le repo en privé (2 min, gratuit)

Le code contient la logique métier d'Elio : il n'a pas à être public.

1. github.com > repo **elio** > **Settings** (onglet en haut) > tout en bas, **Danger Zone** > **Change repository visibility** > **Make private**.
2. Confirme en tapant le nom du repo.

Sur un repo privé, GitHub Actions n'est plus illimité : le compte gratuit a 12 USD de calcul offerts par mois.
Le tick des routines (étape 6) tourne sur le petit runner `ubuntu-slim` (0,002 USD la minute) : environ 2 900 passages
par mois, soit environ 6 USD si chaque passage compte pour une minute. Le reste suffit pour la CI des PR. GitHub t'écrit à
90 % et à 100 % ; sans carte enregistrée, les workflows s'arrêtent simplement quand le quota est épuisé, rien n'est facturé.

## 2. Supabase : la base de données (20 min, gratuit)

### 2.1 Créer le projet

1. supabase.com > **Start your project** > connecte-toi avec GitHub.
2. **New project** : nom `elio`, mot de passe de base de données généré (garde-le dans ton gestionnaire de mots de passe),
   région la plus proche de la Suisse. **Create new project**, puis attends 2 minutes.

### 2.2 Créer les tables (une seule fois)

1. Sur ton Mac, ouvre `server/supabase/all_migrations.sql` (toutes les migrations dans l'ordre, en un fichier).
2. Supabase > **SQL Editor** (menu de gauche) > **New query**.
3. Colle tout le contenu du fichier, puis **Run**. Tu dois voir « Success. No rows returned ».

Ce fichier est fait pour un projet neuf. Plus tard, quand une nouvelle migration arrive (ex. `009_....sql`), colle
seulement ce nouveau fichier de `server/supabase/migrations/`, pas tout `all_migrations.sql`.

### 2.3 Les e-mails de connexion (code à 8 chiffres)

L'app te connecte avec un code reçu par e-mail. Deux réglages de Supabase bloquent ça au départ :
l'envoi d'e-mails intégré ne part que vers les membres de l'équipe Supabase, 2 e-mails par heure au maximum,
et, sur le plan gratuit, les projets récents ne peuvent pas modifier les modèles d'e-mail sans leur propre serveur d'envoi.
On branche donc **Resend** (gratuit, 10 min) :

1. resend.com > **Sign up** avec **ton e-mail** (celui avec lequel tu te connecteras à Elio).
2. **API Keys** > **Create API Key** (accès « Sending access ») > copie la clé `re_...`.
3. Supabase > **Authentication** > **Emails** > onglet **SMTP Settings** > active **Enable custom SMTP** :
   - Sender email : `onboarding@resend.dev` · Sender name : `Elio`
   - Host : `smtp.resend.com` · Port : `465`
   - Username : `resend` · Password : la clé `re_...`
   - **Save**.

   Sans domaine à toi, Resend n'envoie qu'à l'adresse de ton compte Resend : parfait pour tester seul.
   Pour inviter d'autres personnes, ajoute ton domaine dans Resend > **Domains** (enregistrements DNS à copier chez ton
   registraire), puis mets une adresse de ce domaine comme Sender email.
4. Toujours dans **Authentication** > **Emails** > onglet **Templates** :
   - **Confirm sign up** : remplace le contenu par
     ```html
     <h2>Ton code Elio</h2>
     <p>Tape ce code dans l'app : <strong>{{ .Token }}</strong></p>
     <p>Il expire dans une heure. Si tu n'as rien demandé, ignore ce message.</p>
     ```
     Sujet : `Ton code Elio : {{ .Token }}`. **Save**.
   - **Magic link or OTP** : même contenu, même sujet. **Save**.

   Il faut les deux : un nouveau compte reçoit « Confirm sign up », un compte déjà confirmé reçoit « Magic link or OTP ».
5. **Authentication** > **Sign In / Providers** > **Email** : vérifie que **Enable Email provider** et **Confirm email**
   sont activés. **Save**.
6. **Authentication** > **URL Configuration** > **Site URL** : tu y mettras l'adresse Vercel à l'étape 5.

### 2.4 Copier les clés

Supabase > **Settings** > **API Keys** (et le bouton **Connect** en haut pour l'URL). Note dans un fichier temporaire :

| Valeur Supabase | Variable |
| --- | --- |
| Project URL (`https://xxxx.supabase.co`) | `NEXT_PUBLIC_SUPABASE_URL` et `EXPO_PUBLIC_SUPABASE_URL` |
| Publishable key (`sb_publishable_...`, ou l'ancienne clé `anon`) | `NEXT_PUBLIC_SUPABASE_ANON_KEY` et `EXPO_PUBLIC_SUPABASE_ANON_KEY` |
| Secret key (`sb_secret_...`, ou l'ancienne clé `service_role`) | `SUPABASE_SERVICE_ROLE_KEY` (serveur uniquement, jamais dans l'app) |

Supabase retire les anciennes clés `anon` et `service_role` début 2027 : prends les nouvelles si elles sont proposées.

Le projet gratuit est mis en pause après une semaine sans activité. Le tick des routines (étape 6) lit la base toutes les
15 minutes, ce qui devrait suffire à le garder éveillé ; sinon, Supabase t'écrit et un clic le relance.

## 3. Anthropic : la clé de Claude (5 min, quelques dollars de crédit)

1. platform.claude.com > crée un compte > **Billing** : achète des crédits (le minimum proposé suffit largement
   pour tester : un message coûte environ 0,1 centime avec Claude Haiku 5.5). Laisse l'**auto-reload** désactivé.
2. **Spend limits** (platform.claude.com/spending/spend-limits) > ton workspace > **Set limit** : mets par exemple 10 USD par mois.
   Elio a aussi ses propres plafonds par personne (`DAILY_MESSAGE_LIMIT`, `MONTHLY_COST_LIMIT_USD`).
3. **API Keys** > **Create Key**, nom `elio-vercel`. Copie la clé `sk-ant-...` tout de suite (elle ne sera plus affichée) :
   c'est `ANTHROPIC_API_KEY`.

## 4. Le secret des routines (1 min, gratuit)

Dans le Terminal : `openssl rand -hex 32`. Copie le résultat : c'est `CRON_SECRET` (même valeur sur Vercel et sur GitHub).

## 5. Vercel : le serveur (15 min, gratuit pour tester)

1. vercel.com > **Sign Up** > **Continue with GitHub** (plan **Hobby**).
2. **Add New...** > **Project** > **Import** à côté de `elio` (autorise l'accès au repo privé si Vercel le demande).
3. **Root Directory** > **Edit** > choisis `server`. Le framework détecté doit être Next.js.
4. **Environment Variables** : ajoute une par une (Key, Value, **Add**) :

   | Key | Value |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | étape 2.4 |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | étape 2.4 (Publishable key) |
   | `SUPABASE_SERVICE_ROLE_KEY` | étape 2.4 (Secret key) |
   | `ANTHROPIC_API_KEY` | étape 3 |
   | `CRON_SECRET` | étape 4 |
   | `NEXT_PUBLIC_SITE_URL` | `https://elio.vercel.app` pour l'instant (corrigé au point 6) |
   | `ADMIN_EMAILS` | ton e-mail (tableau du coût de Claude sur `/api/admin/usage`) |

   Google (étape 7) et Stripe (étape 10) s'ajoutent plus tard, au même endroit : **Settings** > **Environment Variables**.
   Astuce : tu peux aussi coller tout un fichier `.env` d'un coup dans le premier champ Key.
5. **Deploy**. Attends 2 à 3 minutes.
6. Note l'adresse affichée (ex. `https://elio-abc123.vercel.app`, sans `/` final). Mets-la dans :
   - Vercel > **Settings** > **Environment Variables** > `NEXT_PUBLIC_SITE_URL`, puis **Deployments** > dernier déploiement > **...** > **Redeploy** ;
   - Supabase > **Authentication** > **URL Configuration** > **Site URL**.
7. Vérifie : ouvre `https://<ton-adresse>/api/health` dans le navigateur. Tu dois voir `"ok": true`.
   Les booléens de `config` disent ce qui est branché (`google`, `stripe`... passent à `true` aux étapes suivantes).
   Cette page ne montre jamais une valeur.

Pour voir précisément ce qui manque, sur le Mac : copie tes variables dans `server/.env.local`, puis
`cd server && npm install && npm run check-env`. Le script dit en français quelle variable manque ou semble fausse,
et où la trouver, sans jamais afficher une valeur.

Le plan Hobby est réservé à un usage personnel et non commercial. Quand Elio sera vendu, passe à **Pro**
(20 USD par mois) : **Settings** > **Billing** > **Upgrade**.

## 6. GitHub : l'horloge des routines (5 min, gratuit)

Vercel Hobby n'autorise qu'un cron par jour ; la to-do du matin et le bilan du soir passent par un « tick » toutes les
15 minutes lancé par GitHub Actions (`.github/workflows/tick.yml`).

1. github.com > repo **elio** > **Settings** > **Secrets and variables** > **Actions** > **New repository secret** :
   - Name `ELIO_API_URL`, Secret : l'adresse Vercel (sans `/` final). **Add secret**.
   - Name `CRON_SECRET`, Secret : la valeur de l'étape 4. **Add secret**.
2. Onglet **Actions** > **Tick des routines** > **Run workflow** > **Run workflow**. Au bout d'une minute, la ligne doit être verte.

GitHub peut retarder les workflows planifiés de quelques minutes : Elio rattrape une routine manquée pendant 3 heures.

## 7. Google Cloud : Google Agenda (20 min, gratuit)

1. console.cloud.google.com > sélecteur de projet en haut > **New project** > nom `Elio` > **Create**.
2. **APIs & Services** > **Library** > cherche **Google Calendar API** > **Enable**.
   (Gmail API viendra avec le ticket ELIO-18 : même chemin, **Gmail API** > **Enable**.)
3. **Google Auth Platform** (menu de gauche, ou cherche « OAuth consent screen ») > **Get started** :
   nom de l'app `Elio`, ton e-mail d'assistance, audience **External**, ton e-mail de contact > **Create**.
4. **Audience** > **Test users** > **Add users** > ton adresse Gmail. Jusqu'à 100 testeurs.
5. **Clients** > **Create client** > type **Web application**, nom `Elio Vercel` >
   **Authorized redirect URIs** > **Add URI** : `https://<ton-adresse-vercel>/api/google/callback` > **Create**.
6. Copie **Client ID** (`....apps.googleusercontent.com`) et **Client secret** (`GOCSPX-...`) dans Vercel :
   `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET`, puis **Redeploy**. `/api/health` doit montrer `"google": true`.

Bon à savoir : tant que l'app Google est en mode **Testing**, Google coupe l'accès au bout de 7 jours ; il faut alors
relier Google Agenda à nouveau dans les réglages d'Elio. Pour éviter ça, **Audience** > **Publish app** : l'app passe
en production sans vérification, Google affiche un écran « application non validée » (clique **Advanced** puis
**Go to Elio**) et limite à 100 nouveaux utilisateurs. La vérification officielle sera nécessaire pour ouvrir Elio à tous,
et un audit de sécurité pour Gmail (voir le backlog).

## 8. Voie A : Elio dans Expo Go, tout de suite (10 min, gratuit)

1. Sur l'iPhone : App Store > **Expo Go** > Obtenir.
2. Sur le Mac :

   ```bash
   cd mobile
   npm install
   cp .env.example .env
   open -e .env
   ```

   Remplis `EXPO_PUBLIC_API_URL` (adresse Vercel), `EXPO_PUBLIC_SUPABASE_URL` et `EXPO_PUBLIC_SUPABASE_ANON_KEY`
   (Publishable key). Que des valeurs publiques : jamais la Secret key ici. Enregistre.
3. Lance :

   ```bash
   npx expo start --go
   ```

   (`--go` est nécessaire : le projet contient aussi le client de développement de la voie B.)
4. L'iPhone et le Mac sur le même Wi-Fi : scanne le QR code avec l'appareil photo de l'iPhone. Elio s'ouvre dans Expo Go.
   Si rien ne se passe, arrête avec `Ctrl+C` et relance avec `npx expo start --go --tunnel`.
5. Connecte-toi avec ton e-mail (celui du compte Resend) et tape le code reçu.

Sur iPhone, les notifications marchent dans Expo Go une fois `eas init` fait (9.2). Sinon, la to-do du matin reste visible dans l'onglet Aujourd'hui.

## 9. Voie B : la vraie app sur l'iPhone, avec TestFlight

### 9.1 Apple Developer Program (99 USD par an, validation de quelques heures à quelques jours)

Sans ce compte payant, pas de TestFlight, pas d'App Store et pas de notifications push. (L'installation gratuite par câble avec
Xcode reste possible, mais elle expire tous les 7 jours et ne passe jamais par TestFlight.)

1. Sur l'iPhone ou le Mac : app **Apple Developer** ou developer.apple.com/programs/enroll > **Start your enrollment**.
2. Connecte-toi avec ton identifiant Apple (double authentification obligatoire). Choisis **Individual / Sole proprietor**
   et ton nom légal exact (pas de pseudo ni de nom d'entreprise : ça retarde la validation).
3. Paie (99 USD par an, montant affiché en CHF). Attends l'e-mail de bienvenue d'Apple.

### 9.2 Avant le jour J : tout ce qui se fait sans compte Apple (20 min, gratuit)

À faire dans le dossier `mobile/` du dépôt normal, à jour (`git pull`). **Pas** dans la copie faite pour l'installation gratuite :
son identifiant (`ch.elio.app.perso`) n'est pas celui de l'App Store. Joe tape lui-même ses mots de passe et ses codes.

1. Compte gratuit : expo.dev > **Sign up**.
2. `npm ci` : les paquets. Attendu : « added ... packages », sans `ERR`.
3. `npx expo-doctor` : attendu, `20/20 checks passed`. Un paquet pas à jour : `npx expo install --check`, réponds `Y`, puis recommence.
4. `npx eas-cli@latest login` : e-mail (ou nom d'utilisateur) et mot de passe **Expo** (pas Apple).
5. `npx eas-cli@latest init`

   | Question | Réponse |
   | --- | --- |
   | Which account should own this project? | ton compte |
   | Would you like to create a project for @ton-compte/elio? | `Y` |
   | Existing project found... Link this project? (si tu l'as déjà lancé) | `Y` |

   La commande écrit `extra.eas.projectId` dans `app.json`. Vérifie : `git diff app.json` montre un `projectId`. Puis
   `git add app.json && git commit -m "chore(mobile) : projet EAS"` et pousse le commit.
   Tant que ce n'est pas fait, rien ne plante : l'app démarre, elle ne demande juste pas les notifications push.
6. Ouvre `mobile/.env` et vérifie les trois valeurs :
   - `EXPO_PUBLIC_API_URL` = l'adresse **https** du serveur en ligne, jamais `http://192.168...` (elle ne marcherait que chez toi) ;
   - `EXPO_PUBLIC_SUPABASE_URL` et `EXPO_PUBLIC_SUPABASE_ANON_KEY` (Publishable key, jamais la Secret key) ;
   - supprime les lignes vides comme `EXPO_PUBLIC_SITE_URL=`.
7. Envoie-les à Expo (`.env` est ignoré par git, donc jamais envoyé avec le code) :

   ```bash
   npx eas-cli@latest env:push --environment production --environment preview --environment development --path .env
   npx eas-cli@latest env:list --environment production
   ```

   Attendu : « Uploaded env file to production, preview, development. », puis les trois variables dans la liste.
   Si elles existent déjà, il demande s'il faut les remplacer : `Y`. **Sans elles, le build réussit mais l'app ne se connecte pas.**

### 9.3 Jour J : construire et envoyer sur TestFlight (10 min de questions, puis 30 à 60 min d'attente)

Quand : l'e-mail de bienvenue d'Apple est arrivé **et** appstoreconnect.apple.com s'ouvre sans demander de payer.

1. appstoreconnect.apple.com : si un bandeau demande d'accepter un contrat, accepte-le. Sinon l'étape 3 échoue.
2. Dans `mobile/` : `git status` (attendu : rien à commiter) et `npx eas-cli@latest whoami` (attendu : ton compte Expo).
3. Lance `npx testflight`. C'est un raccourci de `npx eas-cli@latest build -p ios --submit` : mêmes questions, même résultat.

   Une session Claude sur le Mac peut lancer la commande, mais **joe répond lui-même** à l'identifiant Apple, au mot de passe et
   au code à 6 chiffres. Ne les écris jamais dans une conversation. Le mot de passe va à Apple, pas aux serveurs d'Expo ;
   il est gardé dans le Trousseau du Mac.

   Questions dans l'ordre (textes d'EAS CLI 28.5 ; une version plus récente peut les tourner autrement) :

   | Question | Réponse |
   | --- | --- |
   | Do you want to log in to your Apple account? | `Y` |
   | Apple ID / Password | l'identifiant du compte développeur, puis son mot de passe |
   | Code de double authentification | les 6 chiffres affichés sur l'iPhone |
   | Choix d'une équipe (seulement s'il y en a plusieurs) | celle à ton nom, **Individual** |
   | Generate a new Apple Distribution Certificate? | `Y` |
   | Generate a new Apple Provisioning Profile? (3 fois : app, widget, partage) | `Y` |
   | Would you like to set up Push Notifications for your project? | **Yes** |
   | Generate a new Apple Push Notifications service key? | `Y` |
   | Generate a new App Store Connect API Key? | `Y` |
   | Select role for the generated API key | **APP_MANAGER** (suffit pour envoyer l'app) |
   | Reuse this ...? (aux lancements suivants) | `Y` |

   Il ne doit **pas** demander l'identifiant de l'app ni le chiffrement : ils sont dans `app.json`. S'il les demande, tu n'es pas
   dans le bon dossier : `Ctrl+C`.
4. Attendu ensuite : une ligne « Synced capabilities » par cible, un lien expo.dev vers le build, puis un lien vers l'envoi.
   Tu peux fermer le Terminal : la suite se passe chez Expo. File d'attente gratuite, compilation, envoi, puis traitement par
   Apple (5 à 10 minutes en général) et e-mail d'Apple.
5. Dans le build sur expo.dev, étape **Spin up build environment** : l'image doit indiquer **Xcode 27**.
6. Note l'**Apple ID** de l'app (App Store Connect > l'app > **App Information**, un nombre) et ajoute-le dans `eas.json`,
   sous `submit.production.ios` : `"ascAppId": "1234567890"`. Commite. Les envois suivants ne cherchent plus l'app.

#### Ce qui est créé tout seul, et ce qui reste à la main

| Créé par la commande | À faire à la main |
| --- | --- |
| Identifiants `ch.elio.app`, `ch.elio.app.widgets`, `ch.elio.app.share-extension` | Payer le compte, accepter les contrats Apple |
| App Group `group.ch.elio.app`, relié aux trois | Vérifier et corriger le nom de la fiche |
| Certificat, 3 profils, droit push de production | Description, captures, mots-clés, catégorie, âge, prix, pays |
| Clé APNs (confiée à Expo) et clé App Store Connect | Questionnaire « Confidentialité de l'app », adresse de la politique |
| L'app dans App Store Connect, en français | Inviter des testeurs externes, puis attendre l'examen bêta d'Apple |
| Groupe interne « Team (Expo) », avec toi dedans | Compte de démo pour l'examinateur, choix du build, **Envoyer pour examen** |
| Numéro de build, augmenté à chaque fois | Changer `version` dans `app.json` après chaque sortie (1.0.0, puis 1.0.1) |

`npx testflight` et `eas submit` envoient le build à TestFlight. **Ils ne publient jamais l'app sur l'App Store.**

Le nom de la fiche vient de `submit.production.ios.appName` dans `eas.json`, et ne sert qu'à la création. S'il est déjà pris,
EAS crée la fiche sous « nom (a1b2c3) » : change-le dans App Store Connect > **App Information**. Le nom sous l'icône est `name`
dans `app.json`.

#### Si ça échoue

| Message | Quoi faire |
| --- | --- |
| « agree to the latest Program License Agreement », « agreement updates » | Accepte les contrats sur developer.apple.com/account et App Store Connect, attends quelques minutes, relance |
| Aucune équipe trouvée, « not enrolled » | Le compte n'est pas encore actif, ou ce n'est pas le bon identifiant Apple |
| Identifiant `ch.elio.app` « is not available » | Quelqu'un l'a déjà. Choisis-en un autre (par ex. `app.helloelio.ios`) et remplace `ch.elio.app` **partout** dans `app.json`, widget et App Group compris. Impossible à changer après le premier envoi |
| Trop de certificats (3 au plus) ou de clés APNs (2 au plus) | Il propose de réutiliser ou de révoquer : réutilise. Ne révoque que ce que tu reconnais |
| « Failed to sync capabilities » | Relance une fois. Sinon developer.apple.com > **Identifiers** > les trois identifiants : coche **App Groups** (`group.ch.elio.app`), et **Push Notifications** sur `ch.elio.app` seulement ; relance |
| Le build échoue sur expo.dev | Ouvre la première étape rouge et donne ses 50 dernières lignes à Claude. Ne relance pas en boucle : 15 builds iOS gratuits par mois |
| Build vert, envoi rouge | Pas besoin de reconstruire : `npx eas-cli@latest submit --platform ios --latest` |
| E-mail Apple ITMS-90683 (« Missing purpose string ») | Un texte d'autorisation manque : ajoute la clé citée dans `ios.infoPlist` d'`app.json`, puis `npx testflight` |
| E-mail Apple ITMS-91053 (« Missing API declaration ») | Ajoute la raison citée dans `ios.privacyManifests` (app) ou `mobile/plugins/withExtensionPrivacy.js` (widget, partage), puis `npx testflight` |
| « Unsupported SDK or Xcode version » | L'image d'Expo est trop vieille ou trop récente pour Apple : fixe `"ios": { "image": "..." }` dans le profil `production`, avec une version de la page Expo ci-dessous |
| Build bloqué sur « Missing Compliance » | Ne devrait pas arriver (`usesNonExemptEncryption: false`). Sinon, TestFlight > le build > **Manage** |
| L'app s'ouvre mais ne se connecte pas | Variables absentes : refais 9.2 point 7, puis `npx testflight` |

Vérifié le 22.12.2026 dans la doc Expo ([npx testflight](https://docs.expo.dev/build-reference/npx-testflight/),
[TestFlight](https://docs.expo.dev/submit/testflight/), [droits synchronisés](https://docs.expo.dev/build-reference/ios-capabilities/),
[eas.json](https://docs.expo.dev/eas/json/), [images de build](https://docs.expo.dev/build-reference/infrastructure/)) et dans le
code d'EAS CLI 28.5.0. Jamais essayé avec un vrai compte Apple.

#### Versions exigées par Apple

- Aujourd'hui : Xcode 26 et SDK iOS 26 au minimum. À partir d'avril 2027 : SDK iOS 27, et une app qui vise iOS 15 ou plus
  ([exigences](https://developer.apple.com/support/upcoming-requirements), [avril 2027](https://developer.apple.com/app-store/submissions/)).
- Elio est déjà bon pour les deux : le SDK 58 d'Expo est construit avec Xcode 27.1 et vise iOS 16.4. `eas.json` ne fixe pas
  d'image, Expo prend celle du SDK.
- **Passer au SDK 59 n'est pas nécessaire pour l'App Store.** Il ne l'est que pour continuer avec Expo Go (voie A), dès début
  janvier 2027. Le plus sûr : sortir la 1.0 avec le SDK 58, puis monter.

### 9.4 Installer sur l'iPhone (5 min)

1. App Store > **TestFlight** > Obtenir.
2. appstoreconnect.apple.com > **Apps** > l'app > **TestFlight** : tu es dans le groupe interne « Team (Expo) » ; sinon, **+** à côté
   de **Internal Testing**, ajoute-toi.
3. Ouvre l'e-mail d'invitation sur l'iPhone > **View in TestFlight** > **Install**. L'icône Elio apparaît.
   L'ancienne version installée par câble est une autre app : supprime-la pour ne pas les confondre.
4. Vérifie, dans cet ordre : connexion par code, notifications acceptées, une phrase dictée, le widget (9.6), Partager >
   « Ranger avec Elio » depuis une autre app, puis partage de la série > **Enregistrer l'image**.

Chaque nouvelle version : relance `npx testflight` dans `mobile/`, TestFlight propose la mise à jour.
Un build TestFlight expire après 90 jours. Pas de vérification d'Apple pour les testeurs internes (jusqu'à 100).

### 9.5 Pour développer : build de développement (facultatif)

Le profil `development` (`mobile/eas.json`) installe une app Elio qui charge le code depuis le Mac, comme Expo Go, mais avec
notifications et modules natifs.

1. `npx eas-cli@latest device:create` > **Website** > ouvre le lien sur l'iPhone > **Download Profile** >
   **Réglages** > **Profil téléchargé** > **Installer**. (Apple peut mettre 24 à 72 heures à accepter un appareil
   tout juste ajouté : si le premier build échoue, réessaie plus tard.)
2. `npx eas-cli@latest build --platform ios --profile development`, choisis ton iPhone dans la liste.
3. Sur la page du build, **Install** > scanne le QR code avec l'iPhone.
4. Première ouverture : iOS demande le **mode développeur**. **Réglages** > **Confidentialité et sécurité** >
   **Mode développeur** > active > **Redémarrer**, puis **Activer** au redémarrage.
5. Sur le Mac : `npx expo start`, puis dans l'app, choisis le serveur du Mac.

Le profil `preview` produit la même app que TestFlight, installable par lien (appareils enregistrés comme au point 1,
100 iPhone par an au maximum) : `npx eas-cli@latest build --platform ios --profile preview`.

### 9.6 Le widget « To-do du jour » (écran d'accueil et écran verrouillé)

Le widget a besoin de la vraie app (voie B) : **il n'existe pas dans Expo Go**, où l'app marche normalement sans lui.
Il arrive avec le premier build qui le contient (`npx testflight`, ou un build de développement 9.5).

1. Si un build a déjà été fait avant le widget : au prochain `npx testflight`, EAS voit la nouvelle cible
   `ExpoWidgetsTarget` (identifiant `ch.elio.app.widgets`) et propose de créer son identifiant et son profil chez Apple : oui.
   Si Apple refuse l'App Group : developer.apple.com > **Certificates, Identifiers & Profiles** > **Identifiers** >
   `ch.elio.app.widgets` > coche **App Groups** > **Configure** > `group.ch.elio.app` > **Save**, puis relance le build.
2. Sur l'iPhone, ouvre Elio une fois et connecte-toi (c'est l'app qui remplit le widget).
3. Appui long sur l'écran d'accueil > **Modifier** > **Ajouter un widget** > **Elio** > « To-do du jour » : petit (3 lignes),
   moyen (4 lignes) ou grand (6 lignes, avec les colis du jour). Pour l'écran verrouillé : appui long dessus > **Personnaliser** >
   **Écran verrouillé** > zone des widgets > **Elio**.
4. Toucher une case coche la tâche tout de suite (iOS 17 ou plus) ; Elio l'envoie au serveur à la prochaine ouverture de
   l'app (ou tout de suite si elle tourne). Toucher le reste du widget ouvre Aujourd'hui.

### 9.7 Parler à Elio à voix haute

La vraie dictée (toucher la mascotte et parler, comme à une personne) a besoin de la vraie app : **elle n'existe pas dans
Expo Go**, où « Parler » ouvre la saisie et où tu dictes avec le micro du clavier iPhone.

1. Fais un nouveau build qui contient le module (`npx testflight`, ou un build de développement 9.5). Rien à configurer
   chez Apple : les autorisations sont déjà dans l'app.
2. Premier appui sur **Parler** : iOS demande l'accès au **micro** puis à la **reconnaissance vocale** : accepte les deux.
   Refusé par erreur ? **Réglages** > **Elio** > active **Micro** et **Reconnaissance vocale**.
3. Parle, puis tais-toi ~1,5 s : la phrase part toute seule. Touche à nouveau la mascotte pour l'envoyer tout de suite,
   ou le bouton clavier pour corriger avant d'envoyer.
4. Si la dictée est indisponible : **Réglages** > **Siri** (ou **Général** > **Clavier**) > active **Dictée**.
5. Pour plus tard : le lien `elio://talk?listen=1` ouvre Elio directement en écoute (raccourci Siri « Parler à Elio »,
   bouton Action, widget).

## 10. Stripe : les abonnements (30 min, frais par paiement seulement)

**À sauter pour la première version : Elio est gratuit.** L'abonnement ne s'active qu'avec `BILLING_ENABLED=1` sur Vercel, et pas avant
que l'app propose l'achat intégré d'Apple.
Commence en **mode test** (interrupteur en haut du Dashboard), refais les mêmes étapes en mode réel au lancement.

1. stripe.com > crée le compte, pays **Suisse**.
2. **Catalogue de produits** > **Créer un produit** > nom `Elio` :
   - prix **Récurrent**, **8 CHF**, **Mensuel** ;
   - **Ajouter un autre prix** : **Récurrent**, **80 CHF**, **Annuel**.
   Pas d'essai sur le prix (Elio gère l'essai lui-même). Copie les deux ID `price_...` :
   `STRIPE_PRICE_MONTHLY` et `STRIPE_PRICE_YEARLY`.
3. **Développeurs** > **Clés API** > **Clé secrète** (`sk_test_...`) : `STRIPE_SECRET_KEY`.
4. **Développeurs** > **Webhooks** > **Ajouter une destination** > URL `https://<ton-adresse-vercel>/api/stripe/webhook`, événements :
   `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `invoice.payment_failed`. Copie la **clé de signature** (`whsec_...`) : `STRIPE_WEBHOOK_SECRET`.
5. **Paramètres** > **Billing** > **Portail client** > active-le (résiliation, changement de carte, factures, passage mensuel/annuel).
6. Ajoute les quatre variables sur Vercel, **Redeploy**. `/api/health` doit montrer `"stripe": true`.
7. Teste sur `/prix` avec la carte `4242 4242 4242 4242`, date future, n'importe quel code.
8. **TWINT** : **Paramètres** > **Moyens de paiement** > **TWINT** > demander l'accès. Stripe exige un site public (pas
   « bientôt disponible »), les prix en CHF, et dans les mentions légales ou les CGV : ton nom complet (ou celui de
   l'entreprise et sa forme juridique), l'adresse complète (rue, numéro, NPA, ville) et un e-mail ou téléphone de contact.
   Tant que TWINT n'est pas approuvé, le paiement propose la carte seule ; ensuite carte + TWINT, sans changer le code.

## 11. Autres agendas : iCloud et Outlook (facultatif, 20 min, gratuit)

Elio lit **tous** les agendas reliés pour éviter les conflits (Google, iCloud, Outlook, plus HyperPlanning) et écrit dans un seul,
l'**agenda principal**, choisi dans l'app (Réglages > Agenda). Sans choix, c'est Google s'il est relié : rien ne change pour
qui n'utilise que Google.

### 11.1 La clé de chiffrement (obligatoire pour iCloud et Outlook)

Le mot de passe iCloud et le jeton Outlook sont chiffrés en base (AES-256-GCM).

1. Dans le Terminal : `openssl rand -hex 32`. Copie la valeur dans Vercel : `CALENDAR_SECRET_KEY`.
2. **Ne la change plus ensuite** : sinon chacun doit relier iCloud et Outlook à nouveau.
3. Supabase > SQL Editor : colle `server/supabase/migrations/013_calendars.sql` > **Run** (projet neuf : `all_migrations.sql` suffit).
4. **Redeploy**. `/api/health` doit montrer `"calendars": true`. La ligne iCloud n'apparaît que si iCloud est allumé (11.2).

### 11.2 iCloud : éteint par défaut

Pour la version de l'App Store, laisse `ICLOUD_ENABLED` vide : le Calendrier de l'iPhone contient déjà iCloud, et l'examen d'Apple
peut refuser une app qui demande un mot de passe pour app. Un iCloud déjà relié continue de marcher et peut être délié.
Pour l'ouvrir quand même : `ICLOUD_ENABLED=1` sur Vercel, puis **Redeploy**. Le reste de cette partie ne sert que dans ce cas.

Apple n'a pas de connexion « OAuth » pour l'agenda : chaque utilisateur crée un **mot de passe pour app** et le colle dans Elio
(Réglages > Agenda > iCloud > Relier). Elio le vérifie tout de suite auprès d'iCloud (CalDAV, `caldav.icloud.com`).

1. Le compte Apple doit avoir la **double authentification** (c'est le cas de presque tous).
2. account.apple.com > **Connexion et sécurité** (Sign-In and Security) > **Mots de passe pour app** (App-Specific Passwords) >
   **Générer** > nom `Elio`. Apple montre un code `xxxx-xxxx-xxxx-xxxx` une seule fois : c'est lui qu'on colle dans Elio.
3. Pour couper l'accès : délier iCloud dans Elio **et** révoquer le mot de passe sur account.apple.com (jusqu'à 25 actifs).
   Changer le mot de passe principal Apple révoque aussi tous les mots de passe pour app : il faut alors relier iCloud à nouveau.

Elio écrit dans le premier agenda iCloud modifiable (souvent « Domicile » / « Home ») et lit tous les agendas d'événements du compte.

### 11.3 Outlook / Microsoft 365 : enregistrer l'app chez Microsoft

Il faut un compte Microsoft avec un annuaire Entra ID (un compte Azure gratuit en crée un).

1. entra.microsoft.com (ou portal.azure.com) > **Entra ID** > **App registrations** > **New registration** :
   - Name : `Elio` ;
   - Supported account types : **Any Entra ID Tenant + Personal Microsoft accounts** (comptes d'école ou d'entreprise **et**
     comptes personnels outlook.com / hotmail) ;
   - Redirect URI : plateforme **Web**, `https://<ton-adresse-vercel>/api/microsoft/callback` > **Register**.
2. Page **Overview** : copie **Application (client) ID** dans Vercel : `MICROSOFT_CLIENT_ID`.
3. **Certificates & secrets** > **Client secrets** > **New client secret** (durée : 24 mois au plus) > copie la colonne **Value**
   (pas le Secret ID, et elle n'est montrée qu'une fois) : `MICROSOFT_CLIENT_SECRET`. Note la date d'expiration : il faudra
   en créer un nouveau avant, sinon Outlook s'arrête pour tout le monde.
4. **API permissions** > **Add a permission** > **Microsoft Graph** > **Delegated permissions** : `Calendars.ReadWrite`,
   `offline_access`, `openid`, `email` > **Add permissions**. Pas besoin de consentement administrateur pour les comptes personnels.
5. **Redeploy**. La ligne Outlook apparaît dans les réglages de l'app.

Bon à savoir : certaines écoles ou entreprises interdisent aux élèves d'autoriser une app externe ; Microsoft affiche alors
« Approbation de l'administrateur requise ». Seul le service informatique peut l'accorder (ou il faut vérifier l'éditeur,
« Publisher verification », dans **Branding & properties**). Les comptes personnels ne sont pas concernés.
Pour retirer l'accès : délier Outlook dans Elio, puis account.microsoft.com > **Confidentialité** > **Applications et services**.

## 12. Les apps de l'iPhone (Calendrier, Rappels, Contacts)

Rien à créer chez Apple ni chez Google, et ça marche déjà dans Expo Go.

1. Supabase > **SQL Editor** : colle `server/supabase/migrations/019_iphone.sql` > **Run**, puis redéploie le serveur.
2. Dans Elio : **Réglages** > **Apps de l'iPhone** > **Connecter** en face de Calendrier, puis de Rappels. iOS demande l'accès :
   choisis **l'accès complet** (dans Expo Go, le message est en anglais et parle d'« Expo Go » ; dans l'app installée, il est en français).
3. **Anniversaires (Contacts)** > **Importer**.

Comment ça se passe : le serveur ne peut pas ouvrir ton téléphone. C'est l'app qui synchronise, à chaque ouverture et après
chaque message à Elio. Elio écrit dans un agenda à part, nommé « Elio ». Si tu y déplaces un événement, Elio suit ; si tu en
supprimes un, sa tâche retourne dans « À placer ». Les rappels copiés arrivent aussi dans « À placer ».

Limite : ce que tu ajoutes dans Calendrier ou Rappels pendant qu'Elio est fermé n'est vu qu'à la prochaine ouverture.

## 13. Compte pour l'examinateur d'Apple

Apple essaie l'app avant de l'accepter (règle 2.1a) et ne peut pas lire le code envoyé par e-mail. On lui donne donc une adresse et un
code fixes, qui n'ouvrent qu'un seul compte, rempli d'exemples. Sans les deux variables ci-dessous, cet accès n'existe pas.

1. **Une adresse à toi que personne ne connaît**, jamais utilisée dans Elio (par exemple un alias `examen-` suivi de lettres au hasard
   sur ton domaine). Qui la connaît peut bloquer l'accès pour la journée en ratant 20 codes. L'app lui envoie aussi de vrais codes : elle doit exister.
2. **Un code de 8 chiffres au hasard** (l'écran de connexion a 8 cases). Dans le Terminal :

   ```bash
   node -e 'console.log(String(crypto.randomInt(1e8)).padStart(8, "0"))'
   ```

3. Dans `server/.env.local`, avec l'URL et la Secret key de Supabase du **vrai** projet, et sur **Vercel** (Production, coche **Sensitive**) :
   `DEMO_ACCOUNT_EMAIL` et `DEMO_ACCOUNT_CODE`. Redéploie. La migration 017 doit être passée (elle compte les essais).
4. Remplis le compte, depuis `server/` :

   ```bash
   npm run demo:seed            # vérifie et dit ce qui serait fait, sans rien changer
   npm run demo:seed -- --oui   # crée le compte, ou efface son contenu et le remplit à neuf
   ```

   La commande ne touche que ce compte et s'arrête si l'adresse appartient déjà à quelqu'un.
5. **Essaie-le toi-même** : dans l'app, tape l'adresse, puis le code. Si un message d'erreur s'affiche à la place, touche
   **J'ai déjà un code** : le bouton apparaît après toute erreur d'envoi.
6. Dans App Store Connect > **App Review Information** : coche **Sign-in required**, mets l'adresse dans *User name*, le code dans
   *Password*, et explique dans les notes (en anglais) :

   > Enter the user name as the email address, tap "Recevoir un code", then type the 8-digit password as the code. No email access is needed.
   > If an error appears instead (the email could not be sent), tap "J'ai déjà un code" and type the same code.

À savoir :

- **Relance la commande juste avant chaque envoi à Apple** : les dates sont calculées par rapport au jour où tu la lances.
- L'examinateur testera sûrement **Supprimer mon compte** : le compte disparaît pour de bon. S'il doit revenir, relance la commande.
- Aujourd'hui affiche « Connecte ton agenda » : c'est normal, Elio range tout dans son agenda interne tant qu'aucun n'est relié.
- 20 essais par jour en tout, réussis ou non. Au-delà, même le bon code est refusé jusqu'à minuit ; les journaux de Vercel disent
  `demo-access plafond d'essais du jour atteint`.
- L'app acceptée, **vide les deux variables** sur Vercel et redéploie. Pour la mise à jour suivante, remets-les avec un nouveau code.

## Checklist

- [ ] Node.js LTS installé, repo cloné
- [ ] Repo GitHub passé en privé
- [ ] Supabase : projet créé, `server/supabase/all_migrations.sql` exécuté sans erreur
- [ ] Resend : compte, clé API, SMTP personnalisé enregistré dans Supabase
- [ ] Supabase : modèles **Confirm sign up** et **Magic link or OTP** avec `{{ .Token }}`, **Confirm email** activé
- [ ] Anthropic : crédits achetés, limite de dépense posée, clé `sk-ant-...` copiée
- [ ] `CRON_SECRET` généré
- [ ] Vercel : projet importé (racine `server`), variables ajoutées, déployé
- [ ] `NEXT_PUBLIC_SITE_URL` et Supabase **Site URL** = adresse Vercel, redéployé
- [ ] `https://<adresse>/api/health` répond `"ok": true`
- [ ] GitHub : secrets `ELIO_API_URL` et `CRON_SECRET`, « Tick des routines » lancé à la main et vert
- [ ] Google Cloud : Calendar API activée, client OAuth Web avec `/api/google/callback`, toi en testeur, clés sur Vercel
- [ ] Voie A : Expo Go installé, `mobile/.env` rempli, `npx expo start --go`, connexion réussie
- [ ] Voie B : Apple Developer Program validé
- [ ] Voie B : `eas init` fait et `app.json` commité, variables poussées sur EAS
- [ ] Voie B : `npx testflight` terminé, Elio installé depuis TestFlight, notifications acceptées
- [ ] Voie B : widget « To-do du jour » ajouté sur l'écran d'accueil, une case cochée depuis le widget visible dans l'app
- [ ] Stripe (mode test) : produit 8 CHF/mois et 80 CHF/an, clé, webhook (5 événements), portail client, variables sur Vercel
- [ ] Stripe : demande TWINT envoyée
- [ ] Autres agendas (facultatif) : `CALENDAR_SECRET_KEY`, migration 013, app Microsoft (client ID, Value du secret, URI `/api/microsoft/callback`)
- [ ] Avant d'envoyer à Apple : `DEMO_ACCOUNT_EMAIL` et `DEMO_ACCOUNT_CODE` sur Vercel, `npm run demo:seed -- --oui`, connexion essayée (étape 13)
- [ ] Avant de rallumer Gmail un jour : remettre `gmail_enabled` à `false` pour tous (SQL dans README, partie Gmail)
- [ ] Première version : `GMAIL_ENABLED` et `ICLOUD_ENABLED` absents ou vides sur Vercel
- [ ] Avant de vendre : Vercel Pro, Stripe en mode réel, domaine vérifié dans Resend, app Google publiée
