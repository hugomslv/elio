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
