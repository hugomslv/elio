# Elio

Ton assistant de la vie de tous les jours. Tu lui parles en vrac, il remplit et recale ton agenda,
t'envoie ta to-do chaque matin, et se souvient de tout sur les gens de ta vie.

## Ce qui est là

| Dossier | Contenu |
| --- | --- |
| `server/` | Le cerveau d'Elio : API Next.js (Vercel), planificateur, Claude, Google Agenda, HyperPlanning, notifications, routines du matin et du soir |
| `server/supabase/migrations/ (dans l'ordre)` | La base de données, multi-utilisateur |
| `server/tests/` | Tests du planificateur (`npm test`) |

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

## Mise en ligne

1. Supabase : créer un projet, coller `server/supabase/migrations/ (dans l'ordre)` dans SQL Editor, activer la connexion par e-mail (code à 6 chiffres).
2. Vercel : importer le repo, dossier racine `server`, ajouter les variables de `.env.example`.
3. Google Cloud : créer un client OAuth « Web application » avec l'URI de redirection `https://<domaine>/api/google/callback`, activer Google Calendar API.
