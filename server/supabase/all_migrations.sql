-- Fichier généré par `npm run migrations:bundle` (server/scripts/bundle-migrations.ts) : ne pas modifier à la main.
-- Toutes les migrations d'Elio dans l'ordre, pour un projet Supabase neuf :
-- colle tout ce fichier dans Supabase > SQL Editor > New query, puis Run.
-- Contenu : 001_init.sql, 002_billing.sql, 003_notes_links.sql, 004_usage.sql, 005_settings.sql, 006_routine_runs.sql, 007_notes_title_backfill.sql, 008_expo_push.sql, 009_mail.sql, 010_telegram.sql, 011_reliability.sql, 012_memory.sql, 013_calendars.sql, 014_people_media.sql, 015_waitlist.sql, 016_streak.sql, 017_site_chat.sql, 018_relation_to_me.sql, 019_iphone.sql, 020_price_test.sql, 021_plans.sql, 022_morning_brief.sql, 023_planned_messages.sql, 024_ical_feeds.sql

-- ===== 001_init.sql =====

-- Base de données d'Elio (Supabase / Postgres).
-- À coller une fois dans Supabase > SQL Editor > New query > Run.
-- Chaque ligne appartient à un compte (owner = auth.users.id) : Elio est multi-utilisateur dès le départ.

create extension if not exists pg_trgm;

-- Réglages et connexions de chaque utilisateur.
create table if not exists profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  first_name text,
  timezone text not null default 'Europe/Zurich',
  google_refresh_token text,          -- lu uniquement par le serveur (service role)
  google_calendar_id text not null default 'primary',
  hyperplanning_url text,
  settings jsonb not null default '{}', -- surcharge de DEFAULT_SETTINGS (heures, repas, marge...)
  created_at timestamptz not null default now()
);

create table if not exists people (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  name text not null,
  birthday text,                -- "YYYY-MM-DD" ou "MM-DD"
  grp text,                     -- Ami, Famille, Couple, Collègue...
  facts text[] not null default '{}',
  interests text[] not null default '{}',
  gift_ideas text[] not null default '{}',
  relations jsonb not null default '[]', -- [{ "name": "Maya", "type": "en couple avec" }]
  updated_at timestamptz not null default now(),
  unique (owner, name)
);

create table if not exists notes (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  text text not null,
  tags text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists tasks (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  title text not null,
  duration_min int not null default 30,
  deadline date,
  earliest date,
  priority int not null default 1,
  status text not null default 'todo' check (status in ('todo', 'done', 'dropped')),
  school_ok boolean not null default false,
  postpone_count int not null default 0,
  scheduled_start timestamptz,
  scheduled_end timestamptz,
  gcal_event_id text,
  created_at timestamptz not null default now(),
  done_at timestamptz
);

create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  text text not null,
  created_at timestamptz not null default now()
);

create table if not exists push_subscriptions (
  endpoint text primary key,
  owner uuid not null references auth.users(id) on delete cascade,
  subscription jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists notes_owner_text_trgm on notes using gin (text gin_trgm_ops);
create index if not exists people_owner on people (owner);
create index if not exists tasks_owner_status on tasks (owner, status, scheduled_start);
create index if not exists messages_owner_created on messages (owner, created_at desc);

-- Un profil est créé automatiquement à l'inscription.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Toutes les lectures et écritures passent par le serveur (clé service role), qui filtre par owner.
-- RLS activé sans politique = aucun accès direct depuis le navigateur.
alter table profiles enable row level security;
alter table people enable row level security;
alter table notes enable row level security;
alter table tasks enable row level security;
alter table messages enable row level security;
alter table push_subscriptions enable row level security;

-- ===== 002_billing.sql =====

-- Abonnements Elio (Stripe) : état de l'abonnement sur chaque profil + journal des événements Stripe.
-- À coller dans Supabase > SQL Editor après 001_init.sql.

alter table profiles
  add column if not exists stripe_customer_id text unique,
  add column if not exists stripe_subscription_id text,
  add column if not exists subscription_status text not null default 'none'
    check (subscription_status in ('trialing', 'active', 'past_due', 'canceled', 'none')),
  add column if not exists subscription_plan text check (subscription_plan in ('monthly', 'yearly')),
  add column if not exists current_period_end timestamptz,
  add column if not exists past_due_since timestamptz, -- premier échec de paiement : point de départ du délai de grâce
  add column if not exists trial_ends_at timestamptz default now() + interval '7 days';

-- Les comptes déjà inscrits reçoivent eux aussi 7 jours d'essai à partir d'aujourd'hui.
update profiles set trial_ends_at = now() + interval '7 days' where trial_ends_at is null;

-- Le profil créé à l'inscription démarre l'essai gratuit de 7 jours.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, trial_ends_at) values (new.id, now() + interval '7 days') on conflict do nothing;
  return new;
end $$;

-- Événements Stripe déjà traités : un même événement renvoyé par Stripe n'est appliqué qu'une fois.
create table if not exists stripe_events (
  id text primary key,
  type text not null,
  processed_at timestamptz not null default now()
);

alter table stripe_events enable row level security;

-- ===== 003_notes_links.sql =====

-- Notes façon Obsidian : titre, date de modification et liens entre notes et personnes.
-- À coller dans Supabase > SQL Editor après les migrations précédentes.

-- Titre facultatif : s'il est vide, l'app affiche la première ligne du texte.
alter table notes add column if not exists title text;
alter table notes add column if not exists updated_at timestamptz not null default now();
update notes set updated_at = created_at where updated_at > created_at;

create index if not exists notes_owner_updated on notes (owner, updated_at desc);
create index if not exists notes_owner_title on notes (owner, lower(title));

-- Les liens matérialisés : [[Cible]] dans une note, ou mention d'une personne connue.
-- Recalculés à chaque création ou modification de la note source.
create table if not exists links (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  from_type text not null check (from_type in ('note', 'person')),
  from_id uuid not null,
  to_type text not null check (to_type in ('note', 'person')),
  to_id uuid not null,
  created_at timestamptz not null default now(),
  unique (owner, from_type, from_id, to_type, to_id)
);

-- Rétroliens : « qui pointe vers moi ? »
create index if not exists links_owner_to on links (owner, to_type, to_id);
-- (owner, from_type, from_id) est déjà couvert par l'index de la contrainte unique.

-- Comme les autres tables : accès uniquement par le serveur (service role), filtré par owner.
alter table links enable row level security;

-- ===== 004_usage.sql =====

-- Suivi du coût de Claude, appel par appel (ELIO-5).
-- Sert aux plafonds par utilisateur et au tableau de bord admin (GET /api/admin/usage).

create table if not exists usage (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  model text not null,                 -- modèle réellement utilisé (response.model)
  input_tokens int not null default 0, -- hors cache
  output_tokens int not null default 0,
  cache_read_tokens int not null default 0,
  cache_write_tokens int not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  kind text not null check (kind in ('interpret', 'answer'))
);

create index if not exists usage_owner_created on usage (owner, created_at desc);
create index if not exists usage_created on usage (created_at);

alter table usage enable row level security;
-- Aucune policy : seul le serveur (service role) lit et écrit. On retire aussi les droits par défaut de Supabase.
revoke all on table usage from anon, authenticated;

-- Coût cumulé d'un utilisateur depuis une date (plafond mensuel).
-- Calculé en base : pas de limite de 1000 lignes de l'API, pas de transfert inutile.
create or replace function public.usage_cost_since(p_owner uuid, p_since timestamptz)
returns numeric
language sql stable
set search_path = ''
as $$
  select coalesce(sum(cost_usd), 0) from public.usage where owner = p_owner and created_at >= p_since;
$$;

-- Résumé par utilisateur et par modèle depuis une date (tableau de bord admin).
-- security definer pour lire l'e-mail dans auth.users ; réservé à la clé service role.
create or replace function public.usage_summary(p_since timestamptz)
returns table (
  owner uuid,
  email text,
  model text,
  calls bigint,
  messages bigint,
  input_tokens bigint,
  output_tokens bigint,
  cache_read_tokens bigint,
  cache_write_tokens bigint,
  cost_usd numeric
)
language sql stable security definer
set search_path = ''
as $$
  select u.owner, a.email::text, u.model,
         count(*),
         count(*) filter (where u.kind = 'interpret'),
         sum(u.input_tokens), sum(u.output_tokens),
         sum(u.cache_read_tokens), sum(u.cache_write_tokens),
         sum(u.cost_usd)
  from public.usage u
  left join auth.users a on a.id = u.owner
  where u.created_at >= p_since
  group by u.owner, a.email, u.model;
$$;

revoke all on function public.usage_cost_since(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.usage_summary(timestamptz) from public, anon, authenticated;
grant execute on function public.usage_cost_since(uuid, timestamptz) to service_role;
grant execute on function public.usage_summary(timestamptz) to service_role;

-- ===== 005_settings.sql =====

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

-- ===== 006_routine_runs.sql =====

-- ELIO-7 : routines (to-do du matin, bilan du soir) à l'heure choisie par chaque utilisateur.
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.

-- Une ligne par routine lancée et par jour local de l'utilisateur.
-- Le tick insère d'abord la ligne pour « réserver » la routine : la contrainte unique garantit
-- qu'elle ne part qu'une fois par jour, même si deux ticks se chevauchent.
create table if not exists routine_runs (
  owner uuid not null references auth.users(id) on delete cascade,
  routine text not null check (routine in ('morning', 'evening')),
  local_date date not null,
  ran_at timestamptz not null default now(),
  unique (owner, routine, local_date)
);
create index if not exists routine_runs_local_date on routine_runs (local_date);

alter table routine_runs enable row level security;
-- Aucune policy : seul le serveur (service role) lit et écrit.
revoke all on table routine_runs from anon, authenticated;

-- ===== 007_notes_title_backfill.sql =====

-- ELIO-9 : le titre déduit du texte est maintenant stocké dans notes.title à la création et à la modification,
-- pour que la résolution des liens et le graphe ne chargent plus le texte complet de toutes les notes.
-- Ce script remplit le titre des anciennes notes avec la même règle que deducedTitle (lib/links.ts) :
-- première ligne non vide, sans # au début, [[Cible|alias]] -> alias, [[Cible]] -> Cible, 80 caractères au plus.
-- À coller dans Supabase > SQL Editor après les migrations précédentes. Sans effet si on le relance.

with first_line as (
  select n.id,
    (select regexp_replace(l, '^\s+|\s+$', '', 'g')
       from unnest(string_to_array(n.text, E'\n')) with ordinality as t(l, i)
      where l ~ '\S'
      order by i
      limit 1) as line
  from notes n
  where n.title is null or n.title !~ '\S'
),
cleaned as (
  select id,
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(line, '^#+\s*', ''),
          '\[\[([^]|]+)\|([^]]+)\]\]', '\2', 'g'),
        '\[\[([^]]+)\]\]', '\1', 'g'),
      '^\s+|\s+$', '', 'g') as title
  from first_line
  where line is not null
)
update notes n
set title = case
  when char_length(c.title) > 80 then regexp_replace(left(c.title, 79), '\s+$', '') || '…'
  else c.title
end
from cleaned c
where n.id = c.id and c.title <> '';

-- ===== 008_expo_push.sql =====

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

-- ===== 009_mail.sql =====

-- ELIO-18 : Gmail dans Elio (tri des mails, colis, brouillons validés).
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.

-- Gmail activé : le refresh token stocké dans profiles couvre aussi les scopes Gmail.
alter table profiles add column if not exists gmail_enabled boolean not null default false;

-- Les appels Claude faits pour lire un mail comptent dans le coût de l'utilisateur.
alter table usage drop constraint if exists usage_kind_check;
alter table usage add constraint usage_kind_check check (kind in ('interpret', 'answer', 'mail'));

-- État de synchro, une ligne par compte : curseur Gmail (historyId) et verrou du tick.
create table if not exists mail_sync (
  owner uuid primary key references auth.users(id) on delete cascade,
  email text,                         -- adresse Gmail (expéditeur des réponses)
  history_id text,                    -- null : premier import à faire (14 derniers jours)
  locked_until timestamptz,           -- un seul tick à la fois par compte
  last_sync_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);

-- Chaque mail vu. La ligne est insérée (pending) avant tout traitement : la contrainte unique
-- garantit qu'un mail n'est jamais traité deux fois, même si deux ticks se chevauchent.
create table if not exists mail_messages (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  gmail_id text not null,
  thread_id text,
  status text not null default 'pending' check (status in ('pending', 'processing', 'done', 'skipped', 'error')),
  attempts int not null default 0,
  from_addr text,
  subject text,
  received_at timestamptz,
  important boolean not null default false,
  category text,
  summary text,
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (owner, gmail_id)
);
create index if not exists mail_messages_queue on mail_messages (owner, status, created_at);
create index if not exists mail_messages_important on mail_messages (owner, important, received_at desc);

-- Colis à venir. Un même envoi (même numéro de suivi, ou même commande chez le même marchand) n'a qu'une ligne.
create table if not exists parcels (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  dedupe_key text not null,
  merchant text,
  carrier text,
  tracking_number text,
  order_ref text,                     -- numéro de commande chez le marchand
  description text,
  expected_date date,
  status text not null default 'ordered' check (status in ('ordered', 'shipped', 'out_for_delivery', 'delivered')),
  mail_id uuid references mail_messages(id) on delete set null,
  notified_eve_at timestamptz,        -- rappel de la veille envoyé
  notified_day_at timestamptz,        -- rappel du jour envoyé (ou cité dans la to-do du matin)
  received_at timestamptz,            -- marqué reçu par l'utilisateur
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner, dedupe_key)
);
create index if not exists parcels_owner_expected on parcels (owner, expected_date);

-- Brouillons de réponse préparés par Elio. Rien ne part sans un tap de l'utilisateur.
create table if not exists mail_drafts (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  mail_id uuid references mail_messages(id) on delete cascade,
  thread_id text,
  to_addr text not null,
  subject text not null,
  body text not null,
  in_reply_to text,                   -- Message-ID du mail d'origine
  refs text,                          -- en-tête References
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'discarded')),
  gmail_sent_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (mail_id)
);
create index if not exists mail_drafts_owner_status on mail_drafts (owner, status);

-- Accès uniquement par le serveur (service role) : RLS activé, aucune policy.
alter table mail_sync enable row level security;
alter table mail_messages enable row level security;
alter table parcels enable row level security;
alter table mail_drafts enable row level security;
revoke all on table mail_sync, mail_messages, parcels, mail_drafts from anon, authenticated;

-- ===== 010_telegram.sql =====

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

-- ===== 011_reliability.sql =====

-- ELIO-14 / ELIO-15 : fiabilité des notifications et des réglages.
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.

-- ELIO-14 : tickets renvoyés par Expo à l'envoi d'une notification. Environ 15 min plus tard,
-- le tick lit les reçus correspondants (getReceipts) : un appareil désinscrit (DeviceNotRegistered)
-- voit son jeton supprimé. Une ligne est retirée dès que son reçu est lu, ou au bout de 24 h
-- (Expo ne garde pas les reçus plus longtemps).
create table if not exists expo_push_tickets (
  id text primary key,                -- identifiant du reçu donné par Expo
  token text not null,                -- jeton de l'appareil visé
  owner uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists expo_push_tickets_created on expo_push_tickets (created_at);

alter table expo_push_tickets enable row level security;
-- Aucune policy : seul le serveur (service role) lit et écrit.
revoke all on table expo_push_tickets from anon, authenticated;

-- ELIO-15 : l'introduction a été terminée ou passée, sur n'importe quel appareil du compte.
alter table profiles add column if not exists onboarded_at timestamptz;

-- ELIO-15 : fusion atomique des réglages (settings || patch) en une seule requête.
-- Deux appareils qui changent chacun un réglage différent ne s'écrasent plus : la ligne est
-- verrouillée par l'UPDATE et la fusion part toujours de la version à jour.
-- p_defaults (DEFAULT_SETTINGS du serveur) sert à vérifier le résultat : la journée doit commencer
-- avant de finir. Sinon l'exception (23514) annule la mise à jour.
create or replace function public.merge_profile_settings(p_owner uuid, p_patch jsonb, p_defaults jsonb)
returns public.profiles
language plpgsql security definer
set search_path = ''
as $$
declare
  saved public.profiles;
  merged jsonb;
begin
  if jsonb_typeof(p_patch) is distinct from 'object' or jsonb_typeof(p_defaults) is distinct from 'object' then
    raise exception 'Réglages invalides' using errcode = '22023';
  end if;

  update public.profiles set settings = settings || p_patch where user_id = p_owner returning * into saved;
  if not found then
    raise exception 'Profil introuvable' using errcode = 'P0002';
  end if;

  merged := p_defaults || saved.settings;
  -- Heures « HH:MM » : l'ordre des octets (collation C) est l'ordre chronologique.
  if (merged ->> 'dayStart') collate "C" >= (merged ->> 'dayEnd') collate "C" then
    raise exception 'La journée doit commencer avant de finir (dayStart < dayEnd)' using errcode = '23514';
  end if;

  return saved;
end;
$$;

revoke all on function public.merge_profile_settings(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.merge_profile_settings(uuid, jsonb, jsonb) to service_role;

-- ===== 012_memory.sql =====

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

-- ===== 013_calendars.sql =====

-- ELIO-26 : d'autres agendas en plus de Google (iCloud par CalDAV, Outlook par Microsoft Graph).
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.

-- Un compte d'agenda relié par fournisseur et par utilisateur. Google reste dans profiles (google_refresh_token).
create table if not exists calendar_accounts (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('icloud', 'outlook')),
  -- Identifiant montré dans l'app : identifiant Apple (iCloud) ou compte Microsoft. Jamais un secret.
  account_label text,
  -- Secret chiffré par le serveur (AES-256-GCM, clé CALENDAR_SECRET_KEY) : mot de passe pour app iCloud
  -- ou refresh token Microsoft. Jamais renvoyé aux apps ni écrit dans les logs.
  secret_enc text not null,
  -- Agenda où Elio écrit : URL de la collection CalDAV (iCloud) ; null = agenda par défaut (Outlook).
  calendar_id text,
  -- Agendas lus pour détecter les conflits (iCloud) ; Outlook lit tous les agendas du compte.
  read_calendars text[] not null default '{}',
  -- Agenda principal : reçoit les rendez-vous et les tâches créés par Elio. Aucun marqué = Google s'il est relié.
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner, provider)
);
-- Au plus un agenda principal par utilisateur.
create unique index if not exists calendar_accounts_one_primary on calendar_accounts (owner) where is_primary;

-- Agenda qui porte l'événement d'une tâche (null = Google, comme avant) : sert à la déplacer au bon endroit.
alter table tasks add column if not exists calendar_provider text check (calendar_provider in ('google', 'icloud', 'outlook'));

-- Jetons à usage unique de la connexion Microsoft, dans la même table que ceux de Google, avec leurs propres usages.
alter table google_link_tokens drop constraint if exists google_link_tokens_purpose_check;
alter table google_link_tokens add constraint google_link_tokens_purpose_check
  check (purpose in ('link', 'web', 'app', 'ms_link', 'ms_app'));

-- Accès uniquement par le serveur (service role) : RLS activé, aucune policy.
alter table calendar_accounts enable row level security;
revoke all on table calendar_accounts from anon, authenticated;

-- ===== 014_people_media.sql =====

-- ELIO-27 : fiches personnes plus vivantes (photos, souvenirs, liens / inspi).
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.
-- Les idées cadeaux restent dans people.gift_ideas : l'app les montre simplement comme « Idées ».

-- Souvenirs : un moment avec la personne, daté si on connaît la date.
create table if not exists person_memories (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  person_id uuid not null references people(id) on delete cascade,
  happened_on date,
  text text not null check (char_length(text) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists person_memories_person on person_memories (owner, person_id, happened_on desc);

-- Photos rangées dans le bucket privé « people », chemin <owner>/<person>/<uuid>.jpg.
-- « avatar » = photo de profil (une seule prête à la fois), « gallery » = souvenir, rattaché ou non à une entrée.
-- Une photo naît « pending » (URL d'envoi signée donnée à l'app) et passe « ready » quand l'app confirme l'envoi.
create table if not exists person_photos (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  person_id uuid not null references people(id) on delete cascade,
  memory_id uuid references person_memories(id) on delete set null,
  kind text not null check (kind in ('avatar', 'gallery')),
  path text not null unique,
  status text not null default 'pending' check (status in ('pending', 'ready')),
  created_at timestamptz not null default now()
);
create index if not exists person_photos_person on person_photos (owner, person_id, created_at desc);

-- Liens / inspi : seul l'aperçu léger est gardé (titre, adresse de l'image OG), jamais le contenu.
create table if not exists person_links (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  person_id uuid not null references people(id) on delete cascade,
  url text not null check (char_length(url) <= 2048),
  kind text not null default 'other' check (kind in ('tiktok', 'instagram', 'youtube', 'other')),
  title text,
  image_url text,
  site_name text,
  note text,
  created_at timestamptz not null default now(),
  unique (owner, person_id, url)
);
create index if not exists person_links_person on person_links (owner, person_id, created_at desc);

-- Accès uniquement par le serveur (service role) : RLS activé, aucune policy.
alter table person_memories enable row level security;
alter table person_photos enable row level security;
alter table person_links enable row level security;
revoke all on table person_memories, person_photos, person_links from anon, authenticated;

-- Bucket privé des photos : JPEG de 5 Mo au plus (l'app réduit les images avant l'envoi, ~300 Ko).
-- Aucune policy sur storage.objects : seuls le serveur (service role) et les URL signées qu'il crée y accèdent.
-- Ignoré hors Supabase (pas de schéma storage) : créer alors le bucket « people » à la main, privé.
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('people', 'people', false, 5242880, array['image/jpeg'])
    on conflict (id) do update
      set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
  end if;
end $$;

-- ===== 015_waitlist.sql =====

-- Liste d'attente du site public.
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.

create table if not exists waitlist (
  id uuid primary key default gen_random_uuid(),
  email text not null check (length(email) between 3 and 254),
  -- Version de la page d'accueil vue (test A/B). Vide si l'expérience était éteinte.
  variant text check (variant in ('a', 'b')),
  -- Provenance : « tiktok », « direct », un site, ou utm_source.
  source text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  -- Preuve du consentement : le texte exact affiché, sa version et la date.
  consent_version text not null,
  consent_text text not null,
  consented_at timestamptz not null default now()
);

-- Une seule inscription par adresse, sans tenir compte des majuscules.
create unique index if not exists waitlist_email_unique on waitlist (lower(email));

-- Accès uniquement par le serveur (service role) : RLS activé, aucune policy.
alter table waitlist enable row level security;
revoke all on table waitlist from anon, authenticated;

-- ===== 016_streak.sql =====

-- ELIO-42 : série de jours tenus (façon Duolingo), évolution d'Elio et jokers.
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.
--
-- Un jour est « tenu » quand au moins une tâche a été cochée : cela se lit dans tasks.done_at.
-- Il ne manque qu'une information, que le report du soir efface en déplaçant les tâches :
-- quels jours se sont terminés avec des tâches non faites. C'est le rôle de cette table.
-- Un jour sans ligne et sans tâche cochée est neutre : il ne fait ni avancer ni casser la série.
create table if not exists streak_days (
  owner uuid not null references auth.users(id) on delete cascade,
  day date not null,                      -- jour local de l'utilisateur
  -- Jour de repos au moment du bilan : changer ses jours de repos ne réécrit pas le passé.
  rest boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (owner, day)
);

alter table streak_days enable row level security;
-- Aucune policy : seul le serveur (service role) lit et écrit.
revoke all on table streak_days from anon, authenticated;

-- Jours locaux où au moins une tâche a été cochée. Une tâche cochée avant 4 h du matin compte aussi
-- pour la veille : la soirée n'est pas finie. Un tableau (et non des lignes) évite la limite de 1000 lignes de l'API.
create or replace function public.streak_done_days(p_owner uuid, p_tz text)
returns date[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct d.day order by d.day), '{}')
  from public.tasks t
  cross join lateral (values
    ((t.done_at at time zone p_tz)::date),
    (((t.done_at at time zone p_tz) - interval '4 hours')::date)
  ) as d(day)
  where t.owner = p_owner and t.status = 'done' and t.done_at is not null;
$$;

revoke all on function public.streak_done_days(uuid, text) from public, anon, authenticated;
grant execute on function public.streak_done_days(uuid, text) to service_role;

-- ===== 017_site_chat.sql =====

-- Chat public d'Elio sur la page d'accueil : nombre de réponses de l'IA par jour et par visiteur, pour plafonner la dépense.
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.
-- Seulement des compteurs : ni les questions, ni les réponses, ni l'adresse IP ne sont enregistrées.

create table if not exists site_chat_days (
  day date primary key,
  answers int not null default 0
);

-- `visitor` : empreinte de l'adresse IP, calculée par le serveur avec une clé secrète. Elle change chaque jour et est effacée ensuite.
create table if not exists site_chat_visitors (
  day date not null,
  visitor text not null,
  answers int not null default 0,
  primary key (day, visitor)
);

-- Accès uniquement par le serveur (service role) : RLS activé, aucune policy.
alter table site_chat_days enable row level security;
alter table site_chat_visitors enable row level security;
revoke all on table site_chat_days, site_chat_visitors from anon, authenticated;

-- Réserve une réponse pour aujourd'hui (heure suisse). Renvoie « ok », « visiteur » (ce visiteur a eu ses réponses du jour)
-- ou « plafond » (plus de réponses aujourd'hui pour tout le site).
-- Chaque compteur est vérifié et augmenté en une requête : des questions au même instant ne peuvent pas dépasser les limites.
create or replace function public.take_site_chat_answer(p_visitor text, p_visitor_limit int, p_limit int)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Europe/Zurich')::date;
begin
  if coalesce(p_limit, 0) < 1 or coalesce(p_visitor_limit, 0) < 1 then
    return 'plafond';
  end if;
  delete from public.site_chat_visitors where day < today;

  insert into public.site_chat_visitors as v (day, visitor, answers)
  values (today, p_visitor, 1)
  on conflict (day, visitor) do update set answers = v.answers + 1 where v.answers < p_visitor_limit;
  if not found then
    return 'visiteur';
  end if;

  insert into public.site_chat_days as d (day, answers)
  values (today, 1)
  on conflict (day) do update set answers = d.answers + 1 where d.answers < p_limit;
  if not found then
    return 'plafond';
  end if;
  return 'ok';
end;
$$;

revoke all on function public.take_site_chat_answer(text, int, int) from public, anon, authenticated;
grant execute on function public.take_site_chat_answer(text, int, int) to service_role;

-- ===== 018_relation_to_me.sql =====

-- ELIO-49 : ce que la personne est pour l'utilisateur (« Amie », « Frère », « Collègue »…),
-- affiché sous le nom de la fiche. Rempli par Elio quand on dit « ma sœur Léa », modifiable dans l'app.
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.
-- 017 est réservée (chat IA).
alter table people add column if not exists relation_to_me text;

-- Forme courte : 40 caractères au plus (même limite que l'API).
alter table people drop constraint if exists people_relation_to_me_length;
alter table people add constraint people_relation_to_me_length
  check (relation_to_me is null or char_length(relation_to_me) <= 40);

-- ===== 019_iphone.sql =====

-- ELIO-51 : les apps de l'iPhone (Calendrier, Rappels), sans passer par Google.
-- L'app lit et écrit sur le téléphone ; le serveur garde ici ce qu'il lui faut pour planifier.
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.

-- L'agenda de l'iPhone est un agenda relié comme les autres, mais sans secret : l'accès reste sur le téléphone.
alter table calendar_accounts drop constraint if exists calendar_accounts_provider_check;
alter table calendar_accounts add constraint calendar_accounts_provider_check
  check (provider in ('icloud', 'outlook', 'iphone'));
alter table calendar_accounts alter column secret_enc drop not null;
alter table calendar_accounts drop constraint if exists calendar_accounts_secret_required;
alter table calendar_accounts add constraint calendar_accounts_secret_required
  check (provider = 'iphone' or secret_enc is not null);

alter table tasks drop constraint if exists tasks_calendar_provider_check;
alter table tasks add constraint tasks_calendar_provider_check
  check (calendar_provider in ('google', 'icloud', 'outlook', 'iphone'));

-- Dernière photo de l'agenda du téléphone : titres et horaires seulement, remplacée à chaque synchronisation.
create table if not exists device_calendars (
  owner uuid primary key references auth.users(id) on delete cascade,
  events jsonb not null default '[]', -- [{ "id", "title", "start", "end" }], instants en ms
  synced_at timestamptz not null default now()
);

-- Ce qu'Elio veut voir dans l'agenda du téléphone : l'app y recopie ces lignes à chaque ouverture.
create table if not exists elio_events (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  task_id uuid references tasks(id) on delete cascade, -- null : rendez-vous fixe
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists elio_events_owner_start on elio_events (owner, starts_at);

-- Tâche copiée d'un rappel de l'iPhone. reminder_state : le rappel tel que vu à la dernière synchronisation
-- ({ "title", "due", "done" }), pour savoir qui, du téléphone ou d'Elio, a changé depuis. null : rappel disparu.
alter table tasks add column if not exists reminder_id text;
alter table tasks add column if not exists reminder_state jsonb;
create unique index if not exists tasks_owner_reminder on tasks (owner, reminder_id);

-- Accès uniquement par le serveur (service role) : RLS activé, aucune policy.
alter table device_calendars enable row level security;
alter table elio_events enable row level security;
revoke all on table device_calendars from anon, authenticated;
revoke all on table elio_events from anon, authenticated;

-- ===== 020_price_test.sql =====

-- Test de prix du site public (/offre, voir docs/test-de-prix.md). Aucun paiement.
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.

-- Une ligne par affichage ou réponse, sans rien qui désigne la personne (ni e-mail, ni IP, ni identifiant).
create table if not exists price_test_answers (
  id bigint generated always as identity primary key,
  price_chf numeric(5, 2) not null,
  answer text not null check (answer in ('vue', 'oui', 'non', 'raison')),
  reason text,
  source text,
  created_at timestamptz not null default now()
);

-- Accès uniquement par le serveur (service role) : RLS activé, aucune policy.
alter table price_test_answers enable row level security;
revoke all on table price_test_answers from anon, authenticated;

-- Prix auquel la personne a dit oui avant de laisser son adresse. Vide pour une inscription normale.
alter table waitlist add column if not exists price_chf numeric(5, 2);
-- Accord donné sur /offre (version du texte et date), à part du premier accord d'une adresse déjà inscrite.
alter table waitlist add column if not exists price_consent_version text;
alter table waitlist add column if not exists price_consented_at timestamptz;

-- ===== 021_plans.sql =====

-- ELIO-58 : projets sur plusieurs jours (vacances, week-end, camp), souvent pas encore sûrs.
-- Un projet daté bloque ses jours : le planificateur n'y met rien, et Elio prévient avant d'y ajouter autre chose.
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.

create table if not exists plans (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  title text not null,
  status text not null default 'maybe' check (status in ('maybe', 'confirmed', 'cancelled')),
  starts_on date, -- null : dates pas encore connues, rien n'est bloqué
  ends_on date, -- dernier jour, inclus
  place text,
  people text[] not null default '{}', -- noms des fiches
  budget jsonb, -- { "items": [{ "label", "low", "high" }], "saving": "…" } : CHF, par personne, tout le séjour
  note_id uuid references notes(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((starts_on is null) = (ends_on is null)),
  check (ends_on >= starts_on)
);
create index if not exists plans_owner_ends on plans (owner, ends_on);

-- Accès uniquement par le serveur (service role) : RLS activé, aucune policy.
alter table plans enable row level security;
revoke all on table plans from anon, authenticated;

-- ===== 022_morning_brief.sql =====

-- ELIO-55 : météo et train dans le brief du matin.
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.

-- Ville de l'utilisateur (« Fribourg ») et ses coordonnées, remplies au géocodage (Open-Meteo).
alter table profiles add column if not exists home_place text;
alter table profiles add column if not exists home_lat double precision;
alter table profiles add column if not exists home_lon double precision;
-- Trajet habituel en train : gares de départ et d'arrivée (« Fribourg » → « Lausanne »).
alter table profiles add column if not exists commute_from text;
alter table profiles add column if not exists commute_to text;

-- ===== 023_planned_messages.sql =====

-- ELIO-62 : messages à envoyer (WhatsApp) préparés par Elio, une fois ou chaque semaine.
-- Elio n'envoie rien : l'iPhone prévient à l'heure dite et ouvre WhatsApp avec le texte prêt.
-- Le numéro de la personne n'est jamais ici, il reste sur le téléphone.
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.
-- 020 à 022 sont réservées (offre, projets provisoires, brief).
create table if not exists planned_messages (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  to_name text not null check (char_length(to_name) between 1 and 80),
  weekdays smallint[] not null default '{}', -- 1 = lundi … 7 = dimanche ; vide : une seule fois, à on_date
  on_date date,
  at_time text not null check (at_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'), -- heure locale du compte
  texts jsonb not null, -- ["…", "…"] : plusieurs versions du même message, utilisées à tour de rôle
  created_at timestamptz not null default now(),
  check ((cardinality(weekdays) > 0) <> (on_date is not null)),
  check (weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]),
  check (jsonb_typeof(texts) = 'array' and jsonb_array_length(texts) between 1 and 8)
);
create index if not exists planned_messages_owner on planned_messages (owner, created_at);

-- Accès uniquement par le serveur (service role) : RLS activé, aucune policy.
alter table planned_messages enable row level security;
revoke all on table planned_messages from anon, authenticated;

-- ===== 024_ical_feeds.sql =====

-- ELIO-52 : plusieurs liens iCal en lecture seule (école, Moodle, club de gym…).
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.

-- Un lien iCal lu à la demande, jamais écrit. L'URL vaut un mot de passe : le serveur ne la renvoie jamais
-- aux apps, seulement son hôte.
create table if not exists ical_feeds (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  -- Nom montré dans l'app et dans les messages d'Elio (« École », « Gym »…).
  label text not null check (char_length(label) between 1 and 40),
  url text not null check (url like 'https://%' and char_length(url) <= 2000),
  created_at timestamptz not null default now(),
  unique (owner, url)
);
create index if not exists ical_feeds_owner on ical_feeds (owner, created_at);

-- Le lien HyperPlanning déjà enregistré devient le flux « École ». La colonne reste, pour la compatibilité :
-- PATCH /api/profile (hyperplanning_url) écrit toujours ce flux.
insert into ical_feeds (owner, label, url)
select user_id, 'École', hyperplanning_url
from profiles
where hyperplanning_url like 'https://%' and char_length(hyperplanning_url) <= 2000
on conflict (owner, url) do nothing;

-- Accès uniquement par le serveur (service role) : RLS activé, aucune policy.
alter table ical_feeds enable row level security;
revoke all on table ical_feeds from anon, authenticated;
