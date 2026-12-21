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
