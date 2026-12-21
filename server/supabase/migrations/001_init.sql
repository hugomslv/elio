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
