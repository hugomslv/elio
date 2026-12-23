# Modèle de données d'Elio

Base Postgres hébergée par Supabase. Le schéma est la somme des migrations de `server/supabase/migrations/`,
réunies dans `server/supabase/all_migrations.sql` pour un projet neuf.

## Les règles

1. **Un propriétaire partout.** Chaque table de données a une colonne `owner uuid references auth.users(id) on delete cascade`
   (ou `user_id` pour `profiles`). Supprimer un compte efface toutes ses données.
2. **Toute requête filtre sur `owner`.** Le serveur utilise la clé *service role* (`server/lib/db.ts`), qui contourne RLS :
   c'est donc au code de filtrer, toujours, avec `.eq("owner", ctx.userId)`, y compris pour une mise à jour ou une suppression par `id`.
3. **RLS activé, aucune policy.** Le navigateur et l'app (clé *anon*) n'ont aucun accès direct ; les tables récentes retirent
   aussi les droits par défaut (`revoke all ... from anon, authenticated`). Tout passe par l'API Next.js.
4. **Les migrations ne se modifient jamais.** Un changement = un nouveau fichier `NNN_nom.sql`, idempotent
   (`if not exists`, `drop constraint if exists`), puis `npm run migrations:bundle` (la CI vérifie avec `migrations:check`).
5. **Les secrets ne sont jamais stockés en clair** quand on peut l'éviter : jetons de liaison et jetons MCP sont hachés en SHA-256.
   Seul `profiles.google_refresh_token` est en clair (il faut pouvoir l'utiliser), lu uniquement par le serveur.
6. **Les mails ne sont pas stockés.** `mail_messages` garde l'expéditeur, l'objet et le résumé écrit par Elio, jamais le corps.

## Diagramme

Toutes les tables pointent aussi vers `auth.users` par `owner` ; pour la lisibilité, seules les relations entre tables métier sont dessinées.
`links` est polymorphe (une note ou une personne de chaque côté) : ses relations sont en pointillés.

```mermaid
erDiagram
  AUTH_USERS ||--|| profiles : "user_id"
  AUTH_USERS ||--o{ people : owner
  AUTH_USERS ||--o{ notes : owner
  AUTH_USERS ||--o{ tasks : owner
  AUTH_USERS ||--o{ mcp_tokens : owner
  tasks ||--o{ pending_moves : "task_id"
  AUTH_USERS ||--o{ plans : owner
  notes ||--o| plans : "note_id"
  notes ||..o{ links : "from_id / to_id"
  people ||..o{ links : "from_id / to_id"
  mail_messages ||--o{ parcels : "mail_id"
  mail_messages ||--o| mail_drafts : "mail_id"
  AUTH_USERS ||--o| mail_sync : owner
  AUTH_USERS ||--o| telegram_links : owner

  profiles {
    uuid user_id PK
    text first_name
    text timezone
    text google_refresh_token
    text google_calendar_id
    text hyperplanning_url
    jsonb settings
    boolean gmail_enabled
    text subscription_status
    timestamptz trial_ends_at
    timestamptz onboarded_at
  }
  people {
    uuid id PK
    uuid owner FK
    text name "unique par owner"
    text birthday "AAAA-MM-JJ ou MM-JJ"
    text grp
    text_array facts
    text_array interests
    text_array gift_ideas
    jsonb relations "[{name, type}]"
  }
  notes {
    uuid id PK
    uuid owner FK
    text title
    text text
    text_array tags
    timestamptz created_at
    timestamptz updated_at
  }
  links {
    uuid id PK
    uuid owner FK
    text from_type "note | person"
    uuid from_id
    text to_type "note | person"
    uuid to_id
  }
  tasks {
    uuid id PK
    uuid owner FK
    text title
    int duration_min
    date deadline
    date earliest
    int priority
    text status "todo | done | dropped"
    timestamptz scheduled_start
    timestamptz scheduled_end
    text gcal_event_id
    timestamptz remind_at "012"
    timestamptz done_at
  }
  pending_moves {
    uuid id PK
    uuid task_id FK
    timestamptz new_start
    timestamptz new_end
  }
  mail_messages {
    uuid id PK
    uuid owner FK
    text gmail_id "unique par owner"
    text status
    text from_addr
    text subject
    text summary
    boolean important
    timestamptz received_at
  }
  parcels {
    uuid id PK
    uuid owner FK
    text dedupe_key "unique par owner"
    text merchant
    text carrier
    text tracking_number
    date expected_date
    text status
    uuid mail_id FK
    timestamptz received_at
  }
  mail_drafts {
    uuid id PK
    uuid mail_id FK
    text to_addr
    text subject
    text body
    text status
  }
  mail_sync {
    uuid owner PK
    text history_id
    timestamptz locked_until
  }
  telegram_links {
    bigint chat_id PK
    uuid owner "unique"
    boolean notify
  }
  mcp_tokens {
    uuid id PK
    uuid owner FK
    text token_hash "unique, SHA-256"
    text name
    timestamptz last_used_at
    timestamptz expires_at "90 jours"
  }
```

## Les tables

### Le cœur : agenda, tâches, personnes, notes

| Table | Contenu | Écrite par | Lue par |
| --- | --- | --- | --- |
| `profiles` | Réglages du compte (prénom, fuseau, `settings` en JSON), connexions Google et HyperPlanning, état de l'abonnement Stripe | inscription (trigger `handle_new_user`), `lib/profileStore.ts` (fusion atomique `merge_profile_settings`), `lib/billing.ts` (webhook Stripe), routes Google | tout le serveur via `loadCtx` |
| `tasks` | Choses à faire. Le planificateur choisit `scheduled_start/end` et crée l'événement Google (`gcal_event_id`). `remind_at` (012) : rappel à heure fixe | `lib/orchestrator.ts` (ajout, fin, déplacements), `lib/routines.ts` (report du soir), `app/api/tasks` (cocher) | planificateur, to-do du matin, mémoire |
| `streak_days` (016) | Jours finis avec des tâches non faites (et si c'était un jour de repos), que le report du soir effacerait. Les jours tenus, eux, se lisent dans `tasks.done_at` (fonction `streak_done_days`) | `lib/streak.ts` (`recordLeftovers`, avant le report du soir) | série de jours tenus (`GET /api/streak`) |
| `pending_moves` | Déplacements proposés en mode « demander avant de déplacer » | `lib/pendingMoves.ts` | idem |
| `people` | Une fiche par personne : anniversaire, groupe, faits datés, goûts, idées cadeaux, relations (écrites des deux côtés) | `upsertPerson` dans `lib/orchestrator.ts` (messages, mails, partages) | routines (anniversaires), notes, mémoire |
| `notes` | Notes façon Obsidian. `title` est stocké (déduit de la 1re ligne s'il n'est pas choisi) | `lib/notes.ts` (seul point d'entrée : crée, modifie, relie) | app, recherche, mémoire |
| `links` | Liens matérialisés : `[[...]]` dans une note, ou mention d'une personne connue. Recalculés à chaque écriture de la note | `lib/notes.ts` (`relink`, `relinkPerson`) | rétroliens, graphe, mémoire |
| `planned_messages` (023) | Messages WhatsApp à envoyer, une fois ou chaque semaine, en plusieurs versions. Elio n'envoie rien : l'app pose la notif et ouvre WhatsApp. Jamais de numéro | `lib/plannedMessages.ts` | `GET /api/planned-messages`, contexte de Claude |
| `plans` (021) | Projets sur plusieurs jours (vacances, week-end) : `maybe`, `confirmed` ou `cancelled`, dates facultatives, personnes, lieu, budget estimé par personne. Un projet daté bloque ses jours | `lib/plans.ts` (messages de l'utilisateur seulement) | planificateur, agenda, contexte de Claude |
| `messages` | Historique des échanges avec Elio (sert aussi au plafond de messages par jour) | `lib/orchestrator.ts` | `lib/usage.ts` |

Les **rendez-vous** ne sont pas en base : ils vivent dans Google Agenda (et les cours dans HyperPlanning, lu en iCal).
Exception, l'agenda de l'iPhone (ELIO-51), que le serveur ne peut pas ouvrir : `device_calendars` garde la dernière photo envoyée
par l'app (titres et horaires), `elio_events` ce qu'Elio y a créé. `tasks.reminder_id` relie une tâche au rappel dont elle est la copie.
Le serveur les lit à la demande (`lib/gcal.ts`, `lib/hyperplanning.ts`).

### Courrier (Gmail, ELIO-18)

| Table | Contenu | Écrite par |
| --- | --- | --- |
| `mail_sync` | Curseur Gmail (`history_id`) et verrou du tick, une ligne par compte | `lib/mail.ts` |
| `mail_messages` | Chaque mail vu : file de traitement (`status`, `attempts`), expéditeur, objet, **résumé** et importance. Jamais le corps | `lib/mail.ts` |
| `parcels` | Colis à venir, dédoublonnés par `dedupe_key` (numéro de suivi, sinon commande) ; rappels veille et jour J | `lib/mail.ts`, `app/api/parcels/[id]` (reçu) |
| `mail_drafts` | Brouillons de réponse ; rien ne part sans confirmation | `lib/mail.ts`, `app/api/mail/drafts` |

### Notifications, Telegram, abonnements, coût

| Table | Contenu | Écrite par |
| --- | --- | --- |
| `expo_push_tokens` / `expo_push_tickets` | Appareils iPhone et reçus d'envoi Expo | `lib/push.ts` |
| `push_subscriptions` | Abonnements Web Push (site installé sur l'écran d'accueil) | `lib/push.ts` |
| `routine_runs` | Une ligne par routine et par jour local : jamais deux to-do du matin | `lib/routines.ts` |
| `telegram_links` / `telegram_link_tokens` / `telegram_updates` | Chat relié, jetons de liaison hachés, mises à jour déjà traitées | `lib/telegram.ts` |
| `stripe_events` | Événements Stripe déjà appliqués (idempotence) | `lib/billing.ts` |
| `usage` | Chaque appel à Claude : modèle, jetons, coût. `kind` : `interpret`, `answer`, `mail`, `note` (012) | `lib/usage.ts` |
| `site_chat_days` / `site_chat_visitors` (017) | Chat public de la page d'accueil : réponses de l'IA par jour, et par empreinte d'IP du jour. Les lignes `demo-1` à `demo-20` de `site_chat_visitors` comptent les essais du jour sur le compte de démonstration d'Apple (sans adresse IP) | `app/api/elio`, `lib/demoAccess.ts` |
| `google_link_tokens` | Jetons à usage unique (10 min) pour relier Google depuis l'app, hachés | `lib/googleLink.ts` |
| `mcp_tokens` (012) | Jetons personnels du serveur MCP, hachés ; nom choisi, dernière utilisation, expiration (90 jours) | `lib/mcpTokens.ts` |

## Migration 012 (ELIO-29)

- `tasks.remind_at` : rappel à heure fixe. La mémoire l'affiche déjà (`Rappels.md`, `Aujourd'hui.md`, agenda) ;
  Claude ne le remplit pas encore et le tick n'envoie pas encore la notification (prochain ticket).
- Index : rappels et échéances des tâches ouvertes, tâches terminées récentes, résumés de mails récents,
  et recherche insensible à la casse sur les titres de notes et de tâches (`pg_trgm`, déjà installé par 001).
- `mcp_tokens` : voir plus haut.
- `usage.kind` accepte `note` (notes dictées, ELIO-28).

## La mémoire en markdown

`server/lib/memory.ts` transforme ces tables en un dossier de fichiers lisibles par n'importe quelle IA (ou à ouvrir
comme coffre Obsidian). Rien n'est stocké : les fichiers sont recalculés à chaque lecture.

| Fichier | Contenu |
| --- | --- |
| `Index.md` | Ce que contient la mémoire, et quand elle a été générée |
| `Aujourd'hui.md` | To-do du jour, rendez-vous et cours, tâches en retard ou à planifier, rappels (anniversaires à 14 jours, rappels et échéances du jour), colis du jour, mails importants |
| `Agenda/AAAA-MM-JJ.md` | Un fichier par jour qui a quelque chose, de 7 jours avant à 30 jours après aujourd'hui |
| `Personnes/<Nom>.md` | La fiche, ses relations en liens et les notes qui en parlent |
| `Notes/<Titre>.md` | Le texte de la note tel quel, puis ses liens et rétroliens |
| `Rappels.md` | Les 60 prochains jours, et tous les anniversaires |
| `Colis.md` | Colis à venir avec statut, transporteur et suivi |
| `Courrier.md` | Résumés des mails des 14 derniers jours (jamais leur texte) |

Chaque fichier commence par un front matter YAML (`type`, `date`, `titre`, `tags`…) et les liens utilisent le chemin complet
(`[[Personnes/Maya Rossi|Maya Rossi]]`), pour qu'une personne et une note de même nom ne se confondent jamais.
Les noms de fichiers sont nettoyés (`safeFileName`) et dédoublonnés sans tenir compte de la casse ni des accents.

Accès : `GET /api/memory` (JSON, ou `?format=zip`) pour l'utilisateur connecté, et le serveur MCP `/api/mcp`
(voir le README, section « Brancher une IA sur Elio »).
