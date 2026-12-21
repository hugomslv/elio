-- ELIO-11 : notifications natives de l'app mobile (service push d'Expo).
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.

-- Un jeton par appareil. Il est unique : si un autre compte se connecte sur le même téléphone, le jeton change de propriétaire.
create table if not exists expo_push_tokens (
  token text primary key,
  owner uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  -- Dernière fois que l'app a confirmé le jeton (à chaque ouverture avec les notifications autorisées).
  last_used_at timestamptz not null default now()
);
create index if not exists expo_push_tokens_owner on expo_push_tokens (owner);

-- Accès uniquement par le serveur (service role), comme le reste.
alter table expo_push_tokens enable row level security;
