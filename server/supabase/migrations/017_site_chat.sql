-- Chat public d'Elio sur la page d'accueil : nombre de réponses de l'IA par jour, pour plafonner la dépense.
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.
-- Seulement un compteur : ni les questions, ni les réponses, ni l'adresse IP ne sont enregistrées.

create table if not exists site_chat_days (
  day date primary key,
  answers int not null default 0
);

-- Accès uniquement par le serveur (service role) : RLS activé, aucune policy.
alter table site_chat_days enable row level security;
revoke all on table site_chat_days from anon, authenticated;

-- Réserve une réponse pour aujourd'hui (heure suisse). Renvoie false si le plafond du jour est atteint.
-- Tout se passe en une requête : deux visiteurs au même instant ne peuvent pas dépasser le plafond.
create or replace function public.take_site_chat_answer(p_limit int)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
begin
  if coalesce(p_limit, 0) < 1 then
    return false;
  end if;
  insert into public.site_chat_days as d (day, answers)
  values ((now() at time zone 'Europe/Zurich')::date, 1)
  on conflict (day) do update set answers = d.answers + 1 where d.answers < p_limit;
  return found;
end;
$$;

revoke all on function public.take_site_chat_answer(int) from public, anon, authenticated;
grant execute on function public.take_site_chat_answer(int) to service_role;
