-- Abonnements Elio (Stripe) : état de l'abonnement sur chaque profil + journal des événements Stripe.
-- À coller dans Supabase > SQL Editor après 001_init.sql.

alter table profiles
  add column if not exists stripe_customer_id text unique,
  add column if not exists stripe_subscription_id text,
  add column if not exists subscription_status text not null default 'none'
    check (subscription_status in ('trialing', 'active', 'past_due', 'canceled', 'none')),
  add column if not exists subscription_plan text check (subscription_plan in ('monthly', 'yearly')),
  add column if not exists current_period_end timestamptz,
  add column if not exists past_due_since timestamptz, -- premier échec de paiement : point de départ du délai de grâce
  add column if not exists trial_ends_at timestamptz default now() + interval '7 days';

-- Les comptes déjà inscrits reçoivent eux aussi 7 jours d'essai à partir d'aujourd'hui.
update profiles set trial_ends_at = now() + interval '7 days' where trial_ends_at is null;

-- Le profil créé à l'inscription démarre l'essai gratuit de 7 jours.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, trial_ends_at) values (new.id, now() + interval '7 days') on conflict do nothing;
  return new;
end $$;

-- Événements Stripe déjà traités : un même événement renvoyé par Stripe n'est appliqué qu'une fois.
create table if not exists stripe_events (
  id text primary key,
  type text not null,
  processed_at timestamptz not null default now()
);

alter table stripe_events enable row level security;
