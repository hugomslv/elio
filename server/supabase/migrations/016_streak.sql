-- ELIO-42 : série de jours tenus (façon Duolingo), évolution d'Elio et jokers.
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.
--
-- Un jour est « tenu » quand au moins une tâche a été cochée : cela se lit dans tasks.done_at.
-- Il ne manque qu'une information, que le report du soir efface en déplaçant les tâches :
-- quels jours se sont terminés avec des tâches non faites. C'est le rôle de cette table.
-- Un jour sans ligne et sans tâche cochée est neutre : il ne fait ni avancer ni casser la série.
create table if not exists streak_days (
  owner uuid not null references auth.users(id) on delete cascade,
  day date not null,                      -- jour local de l'utilisateur
  -- Jour de repos au moment du bilan : changer ses jours de repos ne réécrit pas le passé.
  rest boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (owner, day)
);

alter table streak_days enable row level security;
-- Aucune policy : seul le serveur (service role) lit et écrit.
revoke all on table streak_days from anon, authenticated;

-- Jours locaux où au moins une tâche a été cochée. Une tâche cochée avant 4 h du matin compte aussi
-- pour la veille : la soirée n'est pas finie. Un tableau (et non des lignes) évite la limite de 1000 lignes de l'API.
create or replace function public.streak_done_days(p_owner uuid, p_tz text)
returns date[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct d.day order by d.day), '{}')
  from public.tasks t
  cross join lateral (values
    ((t.done_at at time zone p_tz)::date),
    (((t.done_at at time zone p_tz) - interval '4 hours')::date)
  ) as d(day)
  where t.owner = p_owner and t.status = 'done' and t.done_at is not null;
$$;

revoke all on function public.streak_done_days(uuid, text) from public, anon, authenticated;
grant execute on function public.streak_done_days(uuid, text) to service_role;
