# Elio

Ton assistant de la vie de tous les jours. Tu lui parles en vrac, il remplit et recale ton agenda,
t'envoie ta to-do chaque matin, et se souvient de tout sur les gens de ta vie.

## Ce qui est là

| Dossier | Contenu |
| --- | --- |
| `server/` | Le cerveau d'Elio : API Next.js (Vercel), planificateur, Claude, Google Agenda, HyperPlanning, notifications, routines du matin et du soir |
| `server/supabase/migrations/ (dans l'ordre)` | La base de données, multi-utilisateur |
| `server/tests/` | Tests du planificateur (`npm test`) |
| `mobile/` | L'app iPhone (Expo, React Native) : connexion, Aujourd'hui, parler à Elio, Personnes |

## Comment Elio décide

1. **Claude** lit ton message et le transforme en actions précises (rendez-vous, tâche, info sur une personne, note, question). Modèle par défaut : Claude Haiku 5.5, environ 0,1 centime par message.
2. **Le planificateur** (`server/lib/planner.ts`, sans IA) calcule les créneaux libres et déplace les tâches flexibles. Les éléments fixes (cours, gym, rendez-vous) ne bougent jamais.
3. **Les routines** tournent seules : to-do à 7 h, bilan et report à 21 h, rappels d'anniversaire à J-14 et le jour J.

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

## Mise en ligne

1. Supabase : créer un projet, coller `server/supabase/migrations/ (dans l'ordre)` dans SQL Editor, activer la connexion par e-mail (code à 6 chiffres).
2. Vercel : importer le repo, dossier racine `server`, ajouter les variables de `.env.example`.
3. Google Cloud : créer un client OAuth « Web application » avec l'URI de redirection `https://<domaine>/api/google/callback`, activer Google Calendar API.
