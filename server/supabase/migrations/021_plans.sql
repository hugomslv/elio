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
