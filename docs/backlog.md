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

## Sprint 2 (21.12.2026)

| Ticket | Sujet | PR | État |
| --- | --- | --- | --- |
| ELIO-6 | Écran Notes dans l'app : liste, éditeur avec liens [[...]], rétroliens, graphe interactif | #10 | Fait |
| ELIO-7 | Routines à l'heure locale de chaque utilisateur (tick toutes les 15 min, jamais de double envoi) | #6 | Fait |
| ELIO-8 | Page de confirmation avant de relier Google | #8 | Fait |
| ELIO-9 | Recalcul des liens quand une personne est créée après coup | #8 | Fait |
| ELIO-10 | Introduction au premier lancement + réglages du rythme | #9 | Fait |
| ELIO-11 | Notifications push natives dans l'app (Expo) | #7 | Fait |

## Sprint 3 (proposé)

| Ticket | Sujet |
| --- | --- |
| ELIO-18 | **Priorité joe** (PR en relecture) : Gmail dans Elio. Lecture des mails, rendez-vous et infos rangés dans l'agenda et les notes, colis à venir repérés (commandes, suivi) avec rappel le jour de livraison, résumé du jour, brouillons de réponse envoyés seulement après validation d'un tap |
| ELIO-19 | **Priorité joe** : boîte « Messages » unique. Bouton Partager d'iOS (WhatsApp, iMessage, captures) + bot Telegram ; Elio range et propose des réponses à copier |
| ELIO-12 | Bouton Partager d'iOS vers Elio (texte, captures de WhatsApp) |
| ELIO-13 | Mise en ligne de test : Vercel + Supabase + build EAS sur l'iPhone de joe (dès que les comptes existent) |
| ELIO-14 | Fiabilité notifications : reçus Expo, retrait du jeton à la déconnexion forcée (401) |
| ELIO-15 | Réglages atomiques côté serveur (`jsonb ||`) et drapeau « introduction faite » lié au compte |
| ELIO-16 | Notes : brouillon local, rechargement de la fiche personne, nettoyage des notes vides orphelines |
| ELIO-17 | Tick par lots quand il y aura beaucoup d'utilisateurs ; comparaison du secret cron en temps constant |

## Plus tard

- Gmail pour tous les utilisateurs : vérification de sécurité Google (scopes restreints, audit CASA, quelques semaines)
- Gmail : notifications push de Google (Pub/Sub, `users.watch`) au lieu du tick de 15 min ; relance des mails restés « processing » après un plantage
- Outlook / iCloud Mail après Gmail
- V3 : partage d'agenda entre amis, vacances à plusieurs
- Publication App Store (licence Apple)
- Graphe des notes avec Reanimated si le déplacement n'est pas fluide sur iPhone

## Règles

- Base de données : jamais modifier une migration existante, en ajouter une nouvelle dans `server/supabase/migrations/`.
- Toute requête serveur filtre sur `owner` = utilisateur connecté.
- Le planificateur reste sans IA. Claude ne fait que comprendre les messages.
- Interface en français, tutoiement.
