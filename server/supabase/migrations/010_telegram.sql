-- ELIO-19b : parler à Elio depuis Telegram.
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.

-- Chat Telegram relié à un compte Elio : un seul chat par compte, un seul compte par chat.
create table if not exists telegram_links (
  chat_id bigint primary key,
  owner uuid not null unique references auth.users(id) on delete cascade,
  -- Nom d'utilisateur Telegram (@...) au moment de la liaison, pour l'afficher dans les Réglages.
  username text,
  -- Envoyer aussi les notifications (to-do du matin, anniversaires, colis) sur Telegram.
  notify boolean not null default false,
  linked_at timestamptz not null default now()
);

-- Jetons de liaison à usage unique (10 min) : seul le hachage SHA-256 est stocké, comme google_link_tokens.
create table if not exists telegram_link_tokens (
  token_hash text primary key,
  owner uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists telegram_link_tokens_expires on telegram_link_tokens (expires_at);

-- Mises à jour déjà reçues : Telegram réessaie tant qu'il n'a pas eu de 200, on ne traite qu'une fois.
create table if not exists telegram_updates (
  update_id bigint primary key,
  received_at timestamptz not null default now()
);
create index if not exists telegram_updates_received on telegram_updates (received_at);

-- Accès uniquement par le serveur (service role) : RLS activé, aucune policy.
alter table telegram_links enable row level security;
alter table telegram_link_tokens enable row level security;
alter table telegram_updates enable row level security;
revoke all on table telegram_links, telegram_link_tokens, telegram_updates from anon, authenticated;
