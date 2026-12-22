-- Chat public d'Elio sur la page d'accueil : nombre de réponses de l'IA par jour et par visiteur, pour plafonner la dépense.
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.
-- Seulement des compteurs : ni les questions, ni les réponses, ni l'adresse IP ne sont enregistrées.

create table if not exists site_chat_days (
  day date primary key,
  answers int not null default 0
);

-- `visitor` : empreinte de l'adresse IP, calculée par le serveur avec une clé secrète. Elle change chaque jour et est effacée ensuite.
create table if not exists site_chat_visitors (
  day date not null,
  visitor text not null,
  answers int not null default 0,
  primary key (day, visitor)
);

-- Accès uniquement par le serveur (service role) : RLS activé, aucune policy.
alter table site_chat_days enable row level security;
alter table site_chat_visitors enable row level security;
revoke all on table site_chat_days, site_chat_visitors from anon, authenticated;

-- Réserve une réponse pour aujourd'hui (heure suisse). Renvoie « ok », « visiteur » (ce visiteur a eu ses réponses du jour)
-- ou « plafond » (plus de réponses aujourd'hui pour tout le site).
-- Chaque compteur est vérifié et augmenté en une requête : des questions au même instant ne peuvent pas dépasser les limites.
create or replace function public.take_site_chat_answer(p_visitor text, p_visitor_limit int, p_limit int)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Europe/Zurich')::date;
begin
  if coalesce(p_limit, 0) < 1 or coalesce(p_visitor_limit, 0) < 1 then
    return 'plafond';
  end if;
  delete from public.site_chat_visitors where day < today;

  insert into public.site_chat_visitors as v (day, visitor, answers)
  values (today, p_visitor, 1)
  on conflict (day, visitor) do update set answers = v.answers + 1 where v.answers < p_visitor_limit;
  if not found then
    return 'visiteur';
  end if;

  insert into public.site_chat_days as d (day, answers)
  values (today, 1)
  on conflict (day) do update set answers = d.answers + 1 where d.answers < p_limit;
  if not found then
    return 'plafond';
  end if;
  return 'ok';
end;
$$;

revoke all on function public.take_site_chat_answer(text, int, int) from public, anon, authenticated;
grant execute on function public.take_site_chat_answer(text, int, int) to service_role;
