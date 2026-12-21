-- ELIO-29 : mémoire lisible par une IA (fichiers markdown, serveur MCP en lecture seule) et notes dictées (ELIO-28).
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes. Sans effet si on le relance.

-- Rappel à heure fixe sur une tâche (« rappelle-moi jeudi à 18 h ») : null = pas de rappel.
-- Lu par la mémoire (Rappels.md, Aujourd'hui.md, agenda) ; l'envoi de la notification viendra avec le tick.
alter table tasks add column if not exists remind_at timestamptz;
create index if not exists tasks_owner_remind on tasks (owner, remind_at) where remind_at is not null and status = 'todo';

-- Échéances des tâches ouvertes (Rappels.md, agenda) sans parcourir toutes les tâches terminées.
create index if not exists tasks_owner_deadline on tasks (owner, deadline) where deadline is not null and status = 'todo';
-- Tâches terminées récemment (to-do du jour, mémoire des 7 derniers jours).
create index if not exists tasks_owner_done on tasks (owner, done_at desc) where status = 'done';

-- Courrier.md : les résumés les plus récents d'un compte.
create index if not exists mail_messages_owner_received on mail_messages (owner, received_at desc) where summary is not null;

-- Liens sortants d'un élément (recalcul des liens, mémoire) : l'index de la contrainte unique commence par
-- (owner, from_type, from_id) et le couvre déjà. Les fiches : (owner, name) est couvert par unique (owner, name).

-- Recherche plein texte (outil « chercher » du serveur MCP) : titres de notes et de tâches, insensible à la casse.
create index if not exists notes_title_trgm on notes using gin (title gin_trgm_ops);
create index if not exists tasks_title_trgm on tasks using gin (title gin_trgm_ops);

-- Jetons personnels pour brancher une IA (Claude, ChatGPT…) sur le serveur MCP en lecture seule.
-- Seul le hachage SHA-256 est stocké, comme google_link_tokens : la valeur n'est montrée qu'une fois.
create table if not exists mcp_tokens (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  token_hash text not null unique,
  name text not null,                 -- « Claude », « ChatGPT »… choisi par l'utilisateur
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  -- Durée de vie limitée : un jeton copié dans une URL (?token=) peut finir dans des journaux ; il expire de lui-même.
  expires_at timestamptz not null default now() + interval '90 days'
);
-- Pour une base où une première version de cette migration (sans expiration) aurait déjà été passée.
alter table mcp_tokens add column if not exists expires_at timestamptz not null default now() + interval '90 days';
create index if not exists mcp_tokens_owner on mcp_tokens (owner, created_at);

alter table mcp_tokens enable row level security;
-- Aucune policy : seul le serveur (service role) lit et écrit.
revoke all on table mcp_tokens from anon, authenticated;

-- Les notes dictées (titre, liens et tags trouvés par Claude) comptent dans le coût de l'utilisateur.
alter table usage drop constraint if exists usage_kind_check;
alter table usage add constraint usage_kind_check check (kind in ('interpret', 'answer', 'mail', 'note'));
