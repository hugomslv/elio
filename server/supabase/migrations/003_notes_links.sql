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
