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
