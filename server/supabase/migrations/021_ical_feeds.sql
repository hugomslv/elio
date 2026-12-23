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
