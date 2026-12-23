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

## Sprint 3 (21.12.2026)

| Ticket | Sujet | PR | État |
| --- | --- | --- | --- |
| ELIO-18 | Gmail : mails rangés dans l'agenda et les notes, colis repérés avec rappel, résumé du matin, réponses envoyées seulement après validation | #15 | Fait |
| ELIO-19 | Bouton Partager d'iOS (messages WhatsApp/iMessage, captures, liens) + brouillon de réponse à copier | #13 | Fait |
| ELIO-19b | Parler à Elio sur Telegram (texte, messages transférés, rappels) | #11 | Fait |
| ELIO-13 | Build iPhone (eas.json, dev client), check-env, /api/health, all_migrations.sql, guide docs/mise-en-route.md | #14 | Fait |
| ELIO-14/15/17 | Reçus Expo, jeton retiré sur 401, réglages atomiques, intro liée au compte, tick par lots | #12 | Fait |

## Sprint 4 (21.12.2026)

| Ticket | Sujet | PR | État |
| --- | --- | --- | --- |
| ELIO-20 | Design v2 « Verre de nuit » sur toute l'app, onglet Agenda | #20 | Fait |
| ELIO-31 | Mascotte Elio animée (logo C « En orbite », 5 expressions, regard qui suit) | #21 | Fait |
| ELIO-29 | Structure de la base (docs/data-model.md), mémoire markdown, serveur MCP, notes dictées | #18 | Fait |
| ELIO-26 | iCloud et Outlook en plus de Google Agenda | #19 | Fait |
| ELIO-25 | Widget to-do sur l'écran d'accueil | #16 | Fait |
| ELIO-27 | Photos, souvenirs et liens sur les fiches personnes | #17 | Fait |

## Sprint 8 (23.12)

| Ticket | Sujet | PR | État |
| --- | --- | --- | --- |
| ELIO-32 | **Demande joe** : dashboard web sur ordinateur (to-do, agenda, personnes, notes, graphe) | | En cours |
| ELIO-52 | Plusieurs liens iCal (école, Moodle, club) au lieu du seul lien HyperPlanning | #50 | PR en brouillon |
| ELIO-55 | Trains (transport.opendata.ch) et météo dans le brief du matin | #48 | PR ouverte |
| ELIO-59 | Restes du sprint 7 : « hier » / « le 20 » dans la to-do, « déplacée par Elio » dans l'Agenda, jour de la semaine dans le récap de Parler | #52 | PR ouverte |
| ELIO-16 | Notes : brouillon local qui survit à une fermeture de l'app, notes vides abandonnées supprimées | #52 | PR ouverte (avec ELIO-59) |

Reste après ELIO-59 : marquer aussi les tâches qu'Elio pousse pour faire de la place (`makeRoom`), ce qui demande une colonne
(migration), et l'étiquette « hier » dans le widget. Le numéro ELIO-59 est aussi pris par la PR #49 (projets pas encore sûrs) : à renuméroter.

## Sprint 7 (22.12, fait) : chaque écran au niveau de la planche de design

| Ticket | Sujet | PR | État |
| --- | --- | --- | --- |
| ELIO-44 | Personnes et fiche | #30 | Fait |
| ELIO-45 | Notes, note dictée et graphe (la dictée passe enfin par Elio) | #31 | Fait |
| ELIO-46 | Réglages, Courrier, écran Abonnement | #32 | Fait |
| ELIO-47 | Parler et widget | #29 | Fait |
| ELIO-48 | Aujourd'hui, écran to-do, Agenda | #34 | Fait |

Reste (tickets serveur) : « Amie » sous le nom (colonne relation_to_me), interrupteurs par type de notification,
étiquettes « hier » / « le 20 » dans la to-do, bloc « déplacé par Elio » dans l'Agenda, jour de la semaine dans le récap de Parler
(les trois derniers : ELIO-59, sprint 8).

## Sprint 6 (22.12, fait) : onboarding et corrections de la revue

| Ticket | Sujet | PR | État |
| --- | --- | --- | --- |
| ELIO-37 | Nouvel onboarding de l'app (DA v2, mascotte, premier message réel) | #25 | Fait |
| ELIO-38 | Mails du tick attendus, panne HyperPlanning tolérée, agenda lu jusqu'à 90 jours (C1, I1, I4) | #24 | Fait |
| ELIO-39 | Déplacer, annuler, modifier, supprimer + historique de conversation (C2) | #27 | Fait |
| ELIO-40 | Jeton Google chiffré + suppression de compte (C3, C4) | #26 | Fait |
| ELIO-41 | Liste « À placer » pour les tâches sans créneau (I3) | #23 | Fait |

## Vers l'App Store

| Ticket | Sujet | État |
| --- | --- | --- |
| ELIO-50 | Version 1 gratuite (abonnement en veille, `BILLING_ENABLED`), accord avant l'IA, lien confidentialité dans l'app | Fait |

## Apps de l'iPhone (22.12) : se connecter sans Google

| Ticket | Sujet | État |
| --- | --- | --- |
| ELIO-51 | **Demande joe** : Calendrier et Rappels de l'iPhone dans les deux sens, anniversaires des Contacts | PR ouverte |
| ELIO-36 | Routines du matin et du soir sans compte Google | Fait avec ELIO-51 |
| ELIO-52 | Plusieurs liens iCal (école, Moodle, club) au lieu du seul lien HyperPlanning | À faire |
| ELIO-53 | Siri et Raccourcis : « Dis Siri, demande à Elio… » (version installée seulement) | À faire |
| ELIO-54 | Sport : lire les entraînements d'Apple Santé (version installée seulement ; Strava interdit l'usage par une IA) | À faire |
| ELIO-55 | Trains (transport.opendata.ch) et météo dans le brief du matin | À faire |
| ELIO-56 | **Demande joe** : petites notifs « Hey boss » (10 min avant, « c'est fait ? », points dans la journée), réglables, posées sur le téléphone | Fait |
| ELIO-62 | **Demande joe** : messages WhatsApp préparés (une fois ou chaque semaine, ton différent), notif à l'heure dite puis WhatsApp ouvert avec le texte prêt | PR ouverte |
| ELIO-57 | **Demande joe** : règles de l'App Store (confidentialité, aide, compte de démonstration, Gmail et iCloud en veille, suppression de fiche, agenda interne, manifestes, premier build) | PR ouverte |

## Projets et vacances

| Ticket | Sujet | État |
| --- | --- | --- |
| ELIO-58 | **Demande joe** : projets pas encore sûrs (vacances de mars) qui bloquent leurs dates, reliés aux personnes, avec une note et un budget estimé (migration 021) | PR ouverte |
| ELIO-59 | **Demande joe**, à valider : offre Pro avec veille du matin, recherches en ligne et mails préparés | Proposé |

## Mise en route (23.12) : tout est prêt dès le début

| Ticket | Sujet | État |
| --- | --- | --- |
| ELIO-60 | **Demande joe** : fêtes, jours fériés et vacances scolaires connus d'office selon la région, demandée dans l'introduction, avec un rappel à l'avance | PR ouverte |
| ELIO-61 | **Demande joe** : importer les contacts dès l'introduction, et compléter une fiche à la main | PR ouverte |

## Sprint 5 (proposé)

| Ticket | Sujet |
| --- | --- |
| ELIO-42 | **Demande joe** : série de jours tenus, jokers, évolution d'Elio et image à partager (PR ouverte) |
| ELIO-43 | Série à deux avec un ami : lien d'invitation (licence Apple), 5 amis au plus, jamais le contenu des tâches |
| ELIO-21 | Premier vrai test sur l'iPhone de joe : corriger tout ce qui coince |
| ELIO-32 | **Demande joe** : dashboard web sur ordinateur (to-do, agenda, personnes, notes, graphe) |
| ELIO-33 | MCP : connexion OAuth (plus de jeton dans l'URL), ouverture à d'autres apps |
| ELIO-34 | Vraie dictée dans l'orbe (reconnaissance vocale native, build EAS) et halo qui suit la voix |
| ELIO-35 | Rappels à l'heure (tasks.remind_at) remplis par Elio et envoyés par le tick |
| ELIO-36 | Routines pour les comptes iCloud/Outlook seuls ; message clair si la clé des agendas change |
| ELIO-22 | Mails : validation pour un rendez-vous d'un expéditeur inconnu ; Gmail en push |
| ELIO-23 | Telegram : file de travail, confirmation avant liaison, limite de débit |
| ELIO-24 | Passage à Expo SDK 59 (Expo Go change début janvier 2027) |
| ELIO-16 | Notes : brouillon local, nettoyage des notes vides orphelines (sprint 8, #52) |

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
