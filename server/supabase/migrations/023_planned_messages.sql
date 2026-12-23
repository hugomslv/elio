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
