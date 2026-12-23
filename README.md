# Elio

Ton assistant de la vie de tous les jours. Tu lui parles en vrac, il remplit et recale ton agenda,
t'envoie ta to-do chaque matin, et se souvient de tout sur les gens de ta vie.

## Mettre Elio en ligne

Tout est dans **[docs/mise-en-route.md](docs/mise-en-route.md)** : guide pas à pas, de zéro à Elio sur ton iPhone
(Supabase, Vercel, Claude, Google, Stripe, Expo, Apple), avec les coûts, les durées et une checklist.

- `GET /api/health` (public) répond `{ ok, version, config }` : des booléens qui disent ce qui est branché, jamais une valeur.
- `npm run check-env` dans `server/` dit en français quelle variable manque ou semble fausse (lit `.env.local`), sans rien afficher de secret.

Page d'accueil (mesure d'audience, test A/B, liste d'attente, référencement) : **[docs/landing.md](docs/landing.md)**.

## Ce qui est là

| Dossier | Contenu |
| --- | --- |
| `server/` | Le cerveau d'Elio : API Next.js (Vercel), planificateur, Claude, Google Agenda, HyperPlanning, notifications, routines du matin et du soir |
| `server/supabase/migrations/` | La base de données, multi-utilisateur (dans l'ordre ; `all_migrations.sql` les réunit pour un projet neuf) |
| `server/tests/` | Tests du planificateur, des routines et du reste (`npm test`) |
| `mobile/` | L'app iPhone (Expo, React Native), design « Verre de nuit » : connexion, introduction, Aujourd'hui (to-do avec colis et mails), Agenda, Parler (la mascotte Elio, qui suit ton doigt et danse quand tu parles), Personnes, Notes et graphe, Courrier, Réglages |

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

L'app se teste sur ton iPhone avec **Expo Go**, sans licence Apple ni câble (sans notifications : il faut pour ça la vraie
app, voir [docs/mise-en-route.md](docs/mise-en-route.md), étape 9).

1. Sur l'iPhone, installe **Expo Go** depuis l'App Store.
2. Sur le Mac (même Wi-Fi que l'iPhone) :

   ```bash
   cd mobile
   npm install
   cp .env.example .env   # puis remplir l'URL de l'API et les clés Supabase publiques
   npx expo start --go
   ```

3. Scanne le QR code affiché dans le terminal avec l'appareil photo de l'iPhone : l'app s'ouvre dans Expo Go.
   Chaque sauvegarde de code se recharge instantanément sur le téléphone.

Pour viser le serveur lancé en local (`npm run dev` dans `server/`), mets dans `EXPO_PUBLIC_API_URL`
l'adresse IP du Mac sur le Wi-Fi (ex. `http://192.168.1.20:3000`), pas `localhost`.
Si le réseau bloque la connexion, `npx expo start --go --tunnel` passe par Internet. Sans `--go`, `expo start`
vise le build de développement (`expo-dev-client`, profil `development` de `mobile/eas.json`).

Commandes utiles dans `mobile/` : `npm test` (tests de la logique pure), `npm run typecheck`,
`npm run icons` (régénère l'icône et le splash dans `assets/`).

### La mascotte Elio

Le logo est un petit personnage (`mobile/components/ElioMascot.tsx`) : il cligne, flotte, suit des yeux ton doigt
et l'inclinaison du téléphone. Sur l'écran Parler, il écoute (il tremble et sautille à chaque mot dicté), réfléchit pendant la réponse,
est content quand c'est fait et dort la nuit.

**Parler à voix haute (ELIO-34).** Dans la vraie app (build EAS de développement ou TestFlight, donc compte Apple
Developer), touche la mascotte : Elio t'écoute, ta phrase s'affiche en direct, son halo suit ta voix et la phrase part
toute seule après ~1,5 s de silence (ou un nouvel appui). Le lien `elio://talk?listen=1` ouvre directement l'écoute
(pour Siri, le bouton Action ou un widget). Dans Expo Go, ce module n'existe pas : « Parler » ouvre la saisie et la dictée
reste celle du micro du clavier iPhone, sans autorisation à donner.
Avec « Réduire les animations » (Réglages iOS > Accessibilité), il reste immobile.

### La série, façon Duolingo

Cocher une seule tâche suffit à tenir sa journée. La carte en haut d'Aujourd'hui ouvre « Ma série » : jours d'affilée, jokers,
calendrier du mois, jours de repos et forme d'Elio (Étincelle, Orbite, Lune, Système, Galaxie).

- **Ne casse jamais la série** : un jour de repos (dimanche par défaut), un jour sans tâche en plan, une tâche reportée
  un jour où une autre a été cochée.
- **Jokers** : 2 au maximum, posés tout seuls un jour où rien n'est coché ; 7 jours d'affilée en rendent un.
- **Évolution** : Elio grandit avec le total de jours tenus, qui ne baisse jamais.
- **Partager** : une image 1080 × 1920 fabriquée sur le téléphone, sans aucune tâche dessus.
- Règles dans `server/lib/streak-core.ts` (pur, testé). Coller `server/supabase/migrations/016_streak.sql` dans Supabase
  **avant** de déployer ; sans elle, l'app marche mais n'affiche pas la série.

### Notifications sur l'iPhone

La to-do du matin, le bilan du soir et les anniversaires arrivent comme de vraies notifications.
Après la connexion, l'app montre un écran « Elio t'envoie ta journée chaque matin » puis la demande d'iOS.

1. Une seule fois, dans `mobile/` : `npx eas-cli@latest login` (compte gratuit expo.dev) puis
   `npx eas-cli@latest init`. Cela écrit `extra.eas.projectId` dans `app.json` : sans lui, pas de jeton.
2. Coller les migrations dans Supabase (`all_migrations.sql` pour un projet neuf, sinon `008_expo_push.sql` puis `011_reliability.sql`)
   (la 011 garde les tickets d'envoi pour lire les reçus d'Expo, fusionne les réglages en base et retient l'introduction par compte).
3. Avec Expo Go sur iPhone, les notifications marchent ; sur Android, il faut une development build.
   Le simulateur iOS n'a pas de jeton : l'app continue simplement sans notifications.
4. Au premier `eas build` (ou `npx testflight`, licence Apple requise), EAS crée la clé APNs et la confie à Expo.
   Si tu actives « Enhanced security for push notifications » sur expo.dev, ajoute `EXPO_ACCESS_TOKEN` sur Vercel.

#### Les petites notifs « Hey boss » (ELIO-56)

« Hey boss, dans 10 min : … » avant un rendez-vous ou une tâche, « C'est fait, boss ? » 5 min après la fin d'une tâche
(boutons **Fait** et **Plus tard**, qui ouvrent l'app), et un point à 12:30 et 17:30. Réglages > Notifications : un interrupteur
général, un par type, et des heures calmes (22:00 à 07:00 par défaut), propres à chaque téléphone.

- Ce sont des notifications **locales** : ni jeton Expo, ni `eas init`, ni licence Apple. Textes écrits d'avance, sans IA.
- Recalculées à chaque chargement de la journée et à chaque case cochée. Un changement fait ailleurs (Telegram, autre appareil)
  n'est pris en compte qu'à la prochaine ouverture de l'app.
- iOS garde 64 notifications en attente : on en pose 60 au plus, sur 7 jours (2 jours pour les tâches, qui peuvent être reportées).
- Si ce téléphone ne reçoit pas les notifications du serveur, l'app envoie aussi un mot le matin et le soir ; sinon non, pour éviter les doublons.
- Règles dans `mobile/lib/nudgeLogic.ts` (pur, testé).

#### Les dates importantes (ELIO-60)

L'introduction demande où la personne habite (pays, canton ou zone scolaire) et si elle étudie ; Réglages > Fêtes et vacances
permet de changer. Elio connaît alors les fêtes (mères, pères, Saint-Valentin…), les jours fériés et les vacances scolaires,
les montre dans l'agenda et prévient à 10:00 : une semaine avant une fête puis le jour même, deux semaines avant Noël, la veille
d'un jour férié, une semaine avant des vacances et le jour avant la reprise. Chaque rappel se coupe dans Réglages > Notifications.

- Tout est calculé sur le serveur, sans IA ni service extérieur (`server/lib/dates.ts`, route `GET /api/dates`) : une correction
  arrive dans l'app sans nouvelle version. Aucune migration, la région est dans `profiles.settings.region`.
- **Une fois par an**, compléter `server/lib/school-holidays.ts` : la Suisse va jusqu'à Noël 2027, la France jusqu'au printemps 2028.
  Sources : liste « Schulferien » de la CDIP (edudoc.ch) et calendrier du ministère français. Une période fixée par chaque
  commune reste absente : pas de date inventée.
- Les notifs sont posées sur le téléphone, 20 dates d'avance au plus : elles arrivent même si l'app n'est pas rouverte.
- Les anniversaires des fiches passent par le même chemin quand le téléphone ne reçoit pas les notifications du serveur.

### Messages WhatsApp à envoyer (ELIO-62)

« Tous les mercredis à 18 h, demande à Mathias s'il vient vendredi, avec un ton différent » : Elio écrit six versions et les utilise à
tour de rôle. À l'heure dite, l'iPhone prévient ; toucher la notif ouvre WhatsApp avec le texte prêt, il reste à appuyer sur Envoyer.
Liste, contact et arrêt dans Réglages > Messages à envoyer, ou en le disant à Elio.

- **Rien ne part tout seul et aucune conversation n'est lue** : WhatsApp ne le permet pas pour un compte personnel, et les outils non
  officiels font bloquer le numéro. Pour qu'Elio lise un message, le lui partager (voir plus bas).
- Notifs locales, posées pour 28 jours à chaque ouverture de l'app. Elles passent outre les heures calmes : l'heure a été choisie.
- Le numéro vient du sélecteur de contacts d'iOS (aucune autorisation) et reste sur le téléphone. Sans numéro, WhatsApp demande à qui envoyer.
- Coller `server/supabase/migrations/023_planned_messages.sql` dans Supabase **avant** de déployer. Sans elle, le reste marche.

### Partager un message vers Elio (iPhone)

WhatsApp et iMessage n'ont pas d'API : on partage à Elio un message, une capture d'écran ou un lien
(Partager > « Ranger avec Elio »). L'écran « Partagé avec Elio » montre l'aperçu, propose d'ajouter un mot,
puis affiche ce qu'Elio a rangé (agenda, tâches, personnes, notes) et, si une réponse est attendue,
un brouillon à copier. Elio n'envoie jamais de message à ta place.

- Côté serveur : `POST /api/share` (`server/lib/share.ts`). Claude Haiku lit les captures, puis le flux habituel range tout.
  Au plus 3 images JPEG/PNG/WebP/GIF de 3 Mo chacune (l'app les réduit avant l'envoi, ~300 Ko).
- Côté app : `expo-share-intent` ajoute une extension de partage iOS (app group `group.ch.elio.app`).
  **Elle ne marche pas dans Expo Go** (l'app y fonctionne normalement, sans le partage) : il faut un build
  de développement (`npx eas-cli@latest build --profile development --platform ios`, licence Apple requise)
  ou `npx expo run:ios` sur un Mac avec Xcode.

## Fiches personnes : photos, souvenirs, liens

Chaque fiche a une photo de profil, une galerie, des souvenirs (un moment, sa date, ses photos), des liens / inspi
(TikTok, Instagram, YouTube, n'importe quel site, avec titre et image d'aperçu) et une simple liste d'« Idées ».
Les relations et les `[[Nom]]` d'une fiche ouvrent la fiche liée. On peut aussi le dire à Elio en vrac
(« super soirée raclette chez Léa hier », « garde https://… pour Tom ») : il range le souvenir ou le lien
(un lien n'est rangé que s'il figure vraiment dans le message).

1. Coller `server/supabase/migrations/014_people_media.sql` dans Supabase. Elle crée aussi le bucket Storage
   **privé** `people` (JPEG, 5 Mo max). Si la création du bucket échoue, le créer à la main :
   Storage > New bucket > `people`, non public, « Allowed MIME types » `image/jpeg`, limite 5 MB. Aucune policy à ajouter.
2. Les photos sont rangées sous `<compte>/<personne>/<uuid>.jpg`. L'app les réduit (~300 Ko), le serveur vérifie
   la fiche puis donne une URL d'envoi signée ; la lecture passe par des URL signées d'une heure.
3. L'aperçu d'un lien est lu par le serveur (https public uniquement, 5 s, 256 Ko au plus) ; seuls le titre et
   l'adresse de l'image sont gardés.

### Widget « To-do du jour » (iPhone)

Sur l'écran d'accueil (petit, moyen, grand) et l'écran verrouillé : les tâches à faire (cyan), les cours (violet) et
les rendez-vous de la journée, les colis attendus, « Tout est fait » quand il ne reste rien. Toucher le widget ouvre Aujourd'hui ;
toucher une case coche la tâche (iOS 17+).

- Construit avec `expo-widgets` (module officiel d'Expo) : la mise en page est en JSX dans `mobile/widgets/TodayWidget.tsx`
  (composants `@expo/ui/swift-ui`), déclarée dans le plugin `expo-widgets` d'`app.json`.
- L'app écrit la journée dans l'App Group `group.ch.elio.app` à chaque chargement et à chaque case cochée (`mobile/lib/widget.ts`,
  logique pure et testée dans `mobile/lib/widgetData.ts`). À minuit, le widget se vide (« Ouvre Elio ») pour ne pas montrer la veille.
- Une case cochée dans le widget change tout de suite à l'écran et part dans une file ; l'app l'envoie au serveur
  (`POST /api/tasks`) à sa prochaine ouverture, avant de recharger la journée. Aucun jeton n'est donné au widget.
- **Il ne marche pas dans Expo Go** (l'app y fonctionne normalement, sans widget) : il faut un build EAS
  (voir [docs/mise-en-route.md](docs/mise-en-route.md), 9.6). EAS crée l'identifiant `ch.elio.app.widgets` chez Apple.

## Migrations de la base

Chaque changement de schéma est un nouveau fichier `server/supabase/migrations/NNN_nom.sql` (ne jamais modifier un fichier existant).
Après en avoir ajouté un, régénère le fichier unique et commite-le :

```bash
cd server
npm run migrations:bundle   # réécrit supabase/all_migrations.sql
```

La CI vérifie qu'il est à jour (`npm run migrations:check`). Projet Supabase neuf : colle `all_migrations.sql` en entier ;
projet existant : colle seulement les nouvelles migrations.

## Routines du matin et du soir

Un « tick » passe toutes les 15 minutes : `GET /api/cron/tick` avec l'en-tête `Authorization: Bearer <CRON_SECRET>`.
Pour chaque utilisateur connecté à Google, il lance la to-do du matin (et les anniversaires) et le bilan du soir
dès que l'heure choisie est passée dans son fuseau (`profiles.timezone`). Si un tick est manqué, la routine est
rattrapée pendant 3 heures, jamais au-delà. La table `routine_runs` (migration `006_routine_runs.sql`) garantit
un seul envoi par routine et par jour local, même si deux ticks se chevauchent.
Les comptes sont lus par pages de 100 et servis 5 par 5 ; après 240 s, le tick s'arrête proprement entre deux groupes
et le suivant reprend là où il en était (les comptes déjà servis n'ont plus rien de dû). Il lit ensuite les reçus
des notifications envoyées il y a au moins 15 min et retire les appareils désinscrits (migration `011_reliability.sql`).

Le projet Vercel est en plan **Pro** : `server/vercel.json` déclare un Vercel Cron qui appelle `/api/cron/tick` toutes les
15 min. Vercel envoie lui-même `Authorization: Bearer <CRON_SECRET>` : il suffit que la variable `CRON_SECRET` existe sur Vercel.
Le workflow GitHub `tick.yml` ne part plus tout seul (sinon le tick tournerait deux fois) ; il reste lançable à la main.

Sur le plan **Hobby** (crons quotidiens seulement, un `*/15` fait échouer le déploiement), il faudrait retirer `crons` de
`server/vercel.json` et remettre le `schedule` de `tick.yml`, appelé gratuitement par GitHub Actions :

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

## Telegram

On peut parler à Elio depuis Telegram, comme dans l'app : textes, messages transférés d'autres conversations
(« message transféré de Léa »), et, si on l'active, les notifications (to-do du matin, anniversaires, colis).
Les vocaux ne sont pas encore compris : Elio demande d'écrire ou d'utiliser la dictée du clavier.

1. Dans Telegram, ouvre **@BotFather**, envoie `/newbot`, choisis un nom (« Elio ») et un identifiant qui finit
   par `bot` (ex. `elio_assistant_bot`). Copie le jeton donné dans `TELEGRAM_BOT_TOKEN` sur Vercel.
   Facultatif chez BotFather : `/setuserpic` (l'icône d'Elio), `/setdescription`, et `/setcommands` avec
   `start - Relier ton compte Elio` et `stop - Délier ce chat`.
2. Choisis un secret (`openssl rand -hex 32`) et mets-le dans `TELEGRAM_WEBHOOK_SECRET` sur Vercel, puis redéploie.
3. Coller `server/supabase/migrations/010_telegram.sql` dans Supabase.
4. Enregistre le webhook (une seule fois, à refaire seulement si le domaine ou le secret change) :

   ```bash
   curl -s "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
     --data-urlencode "url=https://<domaine>/api/telegram/webhook" \
     --data-urlencode "secret_token=$TELEGRAM_WEBHOOK_SECRET" \
     --data-urlencode 'allowed_updates=["message"]'
   ```

   La réponse doit être `{"ok":true,...}`. `getWebhookInfo` (même adresse, sans paramètres) montre l'état et la dernière erreur.
5. Dans l'app : Réglages > Telegram > **Relier Telegram**. Telegram s'ouvre sur le bot, touche **Démarrer** :
   le chat est relié (lien à usage unique, valable 10 minutes). On délie depuis l'app ou en envoyant `/stop` au bot.

Le webhook refuse tout appel sans le bon en-tête `X-Telegram-Bot-Api-Secret-Token`, répond 200 tout de suite
et ignore une mise à jour déjà reçue (Telegram réessaie en cas de lenteur). Un chat non relié reçoit seulement
une explication. Les messages passent par le même chemin que l'app (abonnement, limites, coût suivi).

## Gmail (courrier, colis, réponses)

**Éteint dans la première version.** Sans `GMAIL_ENABLED=1` sur le serveur, l'app ne parle ni de Gmail ni de Courrier, personne ne peut
le relier et le tick ne lit aucun mail ; Google Agenda reste possible. Avant de l'allumer : validation de Google (plus bas), ligne Gmail de
nouveau dans les mentions légales, et `AI_CONSENT_VERSION` augmenté dans `mobile/lib/aiConsentLogic.ts` (nouvelle version de l'app), car
l'accord donné jusque-là ne parle pas des mails. Avant de rallumer, remettre aussi `gmail_enabled` à false pour tous
(`update profiles set gmail_enabled = false where gmail_enabled;`), sinon la lecture reprendrait sans nouvel accord. Tout ce qui suit décrit Gmail allumé.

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

## Brancher une IA sur Elio (mémoire en lecture seule)

Elio range tout (to-do, rappels, agenda, personnes, notes, colis, résumés de mails) dans une **mémoire en markdown**
façon Obsidian : `Aujourd'hui.md`, `Agenda/AAAA-MM-JJ.md`, `Personnes/<Nom>.md`, `Notes/<Titre>.md`, `Rappels.md`,
`Colis.md`, `Courrier.md`. Le détail des fichiers et du schéma est dans **[docs/data-model.md](docs/data-model.md)**.
Tout est en **lecture seule** : une IA branchée ne peut rien modifier, et le texte des mails n'y figure jamais (seulement les résumés).

Pré-requis : coller `server/supabase/migrations/012_memory.sql` dans Supabase.

- **Télécharger** : site > Mon compte > Connecter une IA > « Télécharger ma mémoire (.zip) » (`GET /api/memory?format=zip`).
  Le zip s'ouvre comme coffre Obsidian, ou se donne tel quel à une IA. `GET /api/memory` renvoie les mêmes fichiers en JSON.
- **Serveur MCP** : `https://<domaine>/api/mcp` (Streamable HTTP, spec MCP 2026-07-28 et clients 2025 sans session,
  SDK officiel `@modelcontextprotocol/server`). Outils : `lire_memoire` (un fichier, ou l'index sans chemin),
  `chercher` (plein texte dans les notes, fiches et tâches, sans accents ni casse) et `agenda` (une période, 62 jours au plus).
  Chaque fichier est aussi une ressource `elio://memoire/<chemin>`.

### Créer un jeton

Site > **Mon compte** > Connecter une IA > nom (« Claude », « ChatGPT »…) > **Créer un jeton**. Le jeton (`elio_mcp_…`)
n'est affiché qu'une fois ; seul son hachage est gardé. On peut en avoir 5 ; chacun expire après 90 jours et se révoque d'un clic (effet immédiat).
Un jeton n'ouvre que `/api/mcp`, rien d'autre. Routes : `GET`/`POST /api/mcp/tokens`, `DELETE /api/mcp/tokens/<id>`.

### Le brancher

- **Claude (claude.ai, app de bureau ou mobile)** : Paramètres > Connecteurs > **Ajouter un connecteur personnalisé**.
  Nom : `Elio`. URL : `https://<domaine>/api/mcp?token=elio_mcp_…` (le connecteur personnalisé ne sait pas envoyer
  d'en-tête ; le jeton dans l'adresse reste secret tant qu'on ne partage pas l'URL, et se révoque si besoin).
  Puis, dans une conversation, active Elio dans le menu des outils et demande par exemple « qu'est-ce que j'ai demain ? ».
- **Claude Code** :

  ```bash
  claude mcp add --transport http elio https://<domaine>/api/mcp --header "Authorization: Bearer elio_mcp_..."
  ```

- **Autres IA ou outils compatibles MCP** (ChatGPT en mode développeur, Cursor, VS Code…) : serveur « HTTP » / « Streamable HTTP »
  à l'adresse `https://<domaine>/api/mcp`, avec l'en-tête `Authorization: Bearer elio_mcp_…` (ou `?token=` si l'outil n'accepte que l'URL).
- **IA sans MCP** : télécharger le zip et le joindre à la conversation.

Le serveur ne garde rien entre deux appels, filtre tout sur le propriétaire du jeton et n'écrit aucune donnée dans les journaux
(seulement le type d'une erreur).

## Notes dictées

`POST /api/notes/voice { text }` (app : `api.voiceNote(text)`) : le texte dicté au clavier de l'iPhone est remis au propre
par Claude Haiku, qui trouve le titre, relie les personnes et notes **existantes** avec `[[...]]` et propose 1 à 3 tags ;
la note est ensuite créée comme les autres (liens recalculés). Comme un message : abonnement requis, plafonds appliqués,
coût compté (`usage.kind = 'note'`, migration 012). Si Claude ne rend rien d'utilisable, le texte dicté est gardé tel quel.

## Apps de l'iPhone : Calendrier, Rappels, Contacts (ELIO-51)

Sans Google ni mot de passe : l'accès est donné sur le téléphone, et c'est l'app qui synchronise à chaque ouverture.

- `POST /api/device/sync` reçoit la photo de l'agenda, les rappels et ce que l'utilisateur a changé dans les événements d'Elio ; il
  renvoie ce qui doit figurer sur le téléphone. L'app compare et corrige, donc une synchronisation rejouée ne crée pas de doublon.
- Côté serveur, l'iPhone est un agenda comme les autres (`lib/calendars/iphone.ts`). Côté app, seul `lib/iphoneDevice.ts` touche
  aux modules natifs ; il passe par `expo-calendar/legacy`, la seule version qui marche dans Expo Go au SDK 58.
- `POST /api/device/birthdays` crée ou complète les fiches avec le nom et la date, rien d'autre.

## Autres agendas : iCloud et Outlook (ELIO-26)

Elio lit tous les agendas reliés (Google, iCloud, Outlook, plus HyperPlanning) pour trouver les créneaux libres et prévenir des conflits,
et crée ses rendez-vous et tâches dans un seul : l'**agenda principal** (Réglages > Agenda ; sans choix, Google s'il est relié).

- **Code** : `server/lib/calendars/` : une interface commune (`listBusy`, `createEvent`, `updateEvent`, `deleteEvent`) et un fichier par
  fournisseur (`google.ts` = l'ancien code de `gcal.ts`, `caldav.ts` pour iCloud, `outlook.ts` pour Microsoft Graph), `ics.ts`
  (lecture et écriture iCalendar, heures en UTC), `secret.ts` (chiffrement), `index.ts` (agenda principal, union des créneaux).
  Un agenda secondaire en panne est ignoré ; si l'agenda principal ne répond pas, Elio le dit, comme avant avec Google.
- **iCloud** (éteint par défaut, `ICLOUD_ENABLED=1` pour permettre de nouvelles liaisons) : CalDAV sur `https://caldav.icloud.com` avec l'identifiant Apple et un **mot de passe pour app** (account.apple.com >
  Connexion et sécurité > Mots de passe pour app). `POST /api/calendars/icloud` vérifie auprès d'iCloud avant d'enregistrer,
  `DELETE` délie. Les identifiants ne partent que vers `*.icloud.com` en https, redirections comprises.
- **Outlook / Microsoft 365** : OAuth Microsoft (point d'accès `common` : comptes d'école, d'entreprise et personnels), scopes
  `Calendars.ReadWrite offline_access openid email`. Même schéma que Google : `POST /api/microsoft/link` (lien à usage unique),
  `/api/microsoft/start` (page de confirmation), `/api/microsoft/callback` (state à usage unique + cookie), `DELETE /api/microsoft`.
- **Sans agenda relié** : rendez-vous et tâches vont dans l'agenda interne (`elio_events`). Il reste lu après une liaison, et l'iPhone
  le recopie dès qu'il est relié.
- **Agenda principal** : `GET /api/calendars` (état, jamais de secret), `PATCH /api/calendars` `{ "primary": "icloud" }`.
  Une tâche dont l'événement est dans l'ancien agenda principal y est retirée et recréée dans le nouveau au prochain déplacement.
- **Secrets** : mot de passe pour app et refresh token Microsoft chiffrés en AES-256-GCM avec `CALENDAR_SECRET_KEY`
  (`openssl rand -hex 32`, à ne plus changer), jamais renvoyés aux apps ni écrits dans les logs.
- **Base** : `server/supabase/migrations/013_calendars.sql` (table `calendar_accounts`, colonne `tasks.calendar_provider`).
- **Mise en place** : [docs/mise-en-route.md](docs/mise-en-route.md), étape 11 (clé, App Registration Microsoft, mot de passe pour app Apple).

## Abonnements

**La première version est gratuite** : sans `BILLING_ENABLED=1` sur le serveur, personne n'est bloqué et rien n'est vendu sur le site.
L'app iPhone ne montre ni prix ni lien de paiement (règles 3.1.1 et 3.1.3 d'Apple). N'active pas l'abonnement avant d'avoir ajouté
l'achat intégré d'Apple dans l'app.

Avec `BILLING_ENABLED=1` : essai gratuit de 7 jours sans carte, puis abonnement Stripe sur le site.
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
