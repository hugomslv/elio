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
