# Backlog Elio

Business owner : joe. Organisation : sprints courts. Chaque ticket = une branche + une PR,
faite par un développeur, relue par un relecteur différent avant fusion.

## Sprint 1 (21.12.2026)

| Ticket | Sujet | Statut |
| --- | --- | --- |
| ELIO-1 | App mobile Expo : connexion, Aujourd'hui, chat, Personnes, design | En cours |
| ELIO-2 | Notes façon Obsidian : API notes, liens [[...]], rétroliens, graphe | En cours |
| ELIO-3 | Abonnements Stripe + site vitrine et page de prix | En cours |
| ELIO-4 | Réglages utilisateur + connexion Google depuis le mobile | En cours |
| ELIO-5 | Suivi du coût IA par utilisateur, limites, CI GitHub Actions | En cours |

## Plus tard

- Vue graphe des notes dans l'app mobile (après ELIO-2)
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
