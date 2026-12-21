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
