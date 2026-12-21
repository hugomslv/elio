# Backlog Elio

Business owner : joe. Organisation : sprints courts. Chaque ticket = une branche + une PR,
faite par un développeur, relue par un relecteur différent avant fusion.

## Sprint 1 (21.12.2026)

| Ticket | Sujet | Statut |
| --- | --- | --- |
| ELIO-1 | App mobile Expo : connexion, Aujourd'hui, chat, Personnes, design | Fait |
| ELIO-2 | Notes façon Obsidian : API notes, liens [[...]], rétroliens, graphe | Fait |
| ELIO-3 | Abonnements Stripe + site vitrine et page de prix | Fait |
| ELIO-4 | Réglages utilisateur + connexion Google depuis le mobile | Fait |
| ELIO-5 | Suivi du coût IA par utilisateur, limites, CI GitHub Actions | Fait |

## Sprint 2 (proposé)

| Ticket | Sujet |
| --- | --- |
| ELIO-6 | Écran Notes dans l'app : liste, éditeur avec liens [[...]], rétroliens, graphe interactif |
| ELIO-7 | Routines à l'heure choisie par chaque utilisateur (cron horaire + morningTime/eveningTime) |
| ELIO-8 | Page de confirmation avant de relier Google (« Tu connectes Google au compte x@… ») |
| ELIO-9 | Recalcul des liens quand une personne est créée après coup |
| ELIO-10 | Onboarding : prénom, lien HyperPlanning, Google, notifications, en 4 écrans |
| ELIO-11 | Notifications push natives dans l'app (Expo Notifications) |

## Plus tard

- V2 : mails Gmail (lecture, tri, brouillons validés d'un tap)
- V3 : partage d'agenda entre amis, vacances à plusieurs
- Bouton Partager d'iOS vers Elio (messages WhatsApp, captures)
- Publication App Store (licence Apple)
- Fuseaux horaires par utilisateur pour les routines

## Règles

- Base de données : jamais modifier une migration existante, en ajouter une nouvelle dans `server/supabase/migrations/`.
- Toute requête serveur filtre sur `owner` = utilisateur connecté.
- Le planificateur reste sans IA. Claude ne fait que comprendre les messages.
- Interface en français, tutoiement.
