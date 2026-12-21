-- ELIO-4 : déplacements en attente de confirmation et connexion Google depuis l'app mobile.
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.

-- Mode « demander avant de déplacer » : Elio propose, l'utilisateur répond « oui » ou « non ».
create table if not exists pending_moves (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  task_id uuid not null references tasks(id) on delete cascade,
  title text not null,
  new_start timestamptz not null,
  new_end timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists pending_moves_owner on pending_moves (owner, created_at);

-- Jetons à usage unique et courte durée (10 min) pour connecter Google hors du site :
--  link = lien ouvert par l'app dans le navigateur ; web / app = « state » OAuth, selon l'endroit où revenir.
-- On ne stocke que le hachage SHA-256 du jeton.
create table if not exists google_link_tokens (
  token_hash text primary key,
  owner uuid not null references auth.users(id) on delete cascade,
  purpose text not null check (purpose in ('link', 'web', 'app')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists google_link_tokens_expires on google_link_tokens (expires_at);

-- Accès uniquement par le serveur (service role), comme le reste.
alter table pending_moves enable row level security;
alter table google_link_tokens enable row level security;
