-- Suivi du coût de Claude, appel par appel (ELIO-5).
-- Sert aux plafonds par utilisateur et au tableau de bord admin (GET /api/admin/usage).

create table if not exists usage (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  model text not null,                 -- modèle réellement utilisé (response.model)
  input_tokens int not null default 0, -- hors cache
  output_tokens int not null default 0,
  cache_read_tokens int not null default 0,
  cache_write_tokens int not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  kind text not null check (kind in ('interpret', 'answer'))
);

create index if not exists usage_owner_created on usage (owner, created_at desc);
create index if not exists usage_created on usage (created_at);

alter table usage enable row level security;
-- Aucune policy : seul le serveur (service role) lit et écrit. On retire aussi les droits par défaut de Supabase.
revoke all on table usage from anon, authenticated;

-- Coût cumulé d'un utilisateur depuis une date (plafond mensuel).
-- Calculé en base : pas de limite de 1000 lignes de l'API, pas de transfert inutile.
create or replace function public.usage_cost_since(p_owner uuid, p_since timestamptz)
returns numeric
language sql stable
set search_path = ''
as $$
  select coalesce(sum(cost_usd), 0) from public.usage where owner = p_owner and created_at >= p_since;
$$;

-- Résumé par utilisateur et par modèle depuis une date (tableau de bord admin).
-- security definer pour lire l'e-mail dans auth.users ; réservé à la clé service role.
create or replace function public.usage_summary(p_since timestamptz)
returns table (
  owner uuid,
  email text,
  model text,
  calls bigint,
  messages bigint,
  input_tokens bigint,
  output_tokens bigint,
  cache_read_tokens bigint,
  cache_write_tokens bigint,
  cost_usd numeric
)
language sql stable security definer
set search_path = ''
as $$
  select u.owner, a.email::text, u.model,
         count(*),
         count(*) filter (where u.kind = 'interpret'),
         sum(u.input_tokens), sum(u.output_tokens),
         sum(u.cache_read_tokens), sum(u.cache_write_tokens),
         sum(u.cost_usd)
  from public.usage u
  left join auth.users a on a.id = u.owner
  where u.created_at >= p_since
  group by u.owner, a.email, u.model;
$$;

revoke all on function public.usage_cost_since(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.usage_summary(timestamptz) from public, anon, authenticated;
grant execute on function public.usage_cost_since(uuid, timestamptz) to service_role;
grant execute on function public.usage_summary(timestamptz) to service_role;
