-- ELIO-14 / ELIO-15 : fiabilité des notifications et des réglages.
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.

-- ELIO-14 : tickets renvoyés par Expo à l'envoi d'une notification. Environ 15 min plus tard,
-- le tick lit les reçus correspondants (getReceipts) : un appareil désinscrit (DeviceNotRegistered)
-- voit son jeton supprimé. Une ligne est retirée dès que son reçu est lu, ou au bout de 24 h
-- (Expo ne garde pas les reçus plus longtemps).
create table if not exists expo_push_tickets (
  id text primary key,                -- identifiant du reçu donné par Expo
  token text not null,                -- jeton de l'appareil visé
  owner uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists expo_push_tickets_created on expo_push_tickets (created_at);

alter table expo_push_tickets enable row level security;
-- Aucune policy : seul le serveur (service role) lit et écrit.
revoke all on table expo_push_tickets from anon, authenticated;

-- ELIO-15 : l'introduction a été terminée ou passée, sur n'importe quel appareil du compte.
alter table profiles add column if not exists onboarded_at timestamptz;

-- ELIO-15 : fusion atomique des réglages (settings || patch) en une seule requête.
-- Deux appareils qui changent chacun un réglage différent ne s'écrasent plus : la ligne est
-- verrouillée par l'UPDATE et la fusion part toujours de la version à jour.
-- p_defaults (DEFAULT_SETTINGS du serveur) sert à vérifier le résultat : la journée doit commencer
-- avant de finir. Sinon l'exception (23514) annule la mise à jour.
create or replace function public.merge_profile_settings(p_owner uuid, p_patch jsonb, p_defaults jsonb)
returns public.profiles
language plpgsql security definer
set search_path = ''
as $$
declare
  saved public.profiles;
  merged jsonb;
begin
  if jsonb_typeof(p_patch) is distinct from 'object' or jsonb_typeof(p_defaults) is distinct from 'object' then
    raise exception 'Réglages invalides' using errcode = '22023';
  end if;

  update public.profiles set settings = settings || p_patch where user_id = p_owner returning * into saved;
  if not found then
    raise exception 'Profil introuvable' using errcode = 'P0002';
  end if;

  merged := p_defaults || saved.settings;
  -- Heures « HH:MM » : l'ordre des octets (collation C) est l'ordre chronologique.
  if (merged ->> 'dayStart') collate "C" >= (merged ->> 'dayEnd') collate "C" then
    raise exception 'La journée doit commencer avant de finir (dayStart < dayEnd)' using errcode = '23514';
  end if;

  return saved;
end;
$$;

revoke all on function public.merge_profile_settings(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.merge_profile_settings(uuid, jsonb, jsonb) to service_role;
