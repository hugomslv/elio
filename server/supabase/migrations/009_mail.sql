-- ELIO-18 : Gmail dans Elio (tri des mails, colis, brouillons validés).
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.

-- Gmail activé : le refresh token stocké dans profiles couvre aussi les scopes Gmail.
alter table profiles add column if not exists gmail_enabled boolean not null default false;

-- Les appels Claude faits pour lire un mail comptent dans le coût de l'utilisateur.
alter table usage drop constraint if exists usage_kind_check;
alter table usage add constraint usage_kind_check check (kind in ('interpret', 'answer', 'mail'));

-- État de synchro, une ligne par compte : curseur Gmail (historyId) et verrou du tick.
create table if not exists mail_sync (
  owner uuid primary key references auth.users(id) on delete cascade,
  email text,                         -- adresse Gmail (expéditeur des réponses)
  history_id text,                    -- null : premier import à faire (14 derniers jours)
  locked_until timestamptz,           -- un seul tick à la fois par compte
  last_sync_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);

-- Chaque mail vu. La ligne est insérée (pending) avant tout traitement : la contrainte unique
-- garantit qu'un mail n'est jamais traité deux fois, même si deux ticks se chevauchent.
create table if not exists mail_messages (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  gmail_id text not null,
  thread_id text,
  status text not null default 'pending' check (status in ('pending', 'processing', 'done', 'skipped', 'error')),
  attempts int not null default 0,
  from_addr text,
  subject text,
  received_at timestamptz,
  important boolean not null default false,
  category text,
  summary text,
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (owner, gmail_id)
);
create index if not exists mail_messages_queue on mail_messages (owner, status, created_at);
create index if not exists mail_messages_important on mail_messages (owner, important, received_at desc);

-- Colis à venir. Un même envoi (même numéro de suivi, ou même commande chez le même marchand) n'a qu'une ligne.
create table if not exists parcels (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  dedupe_key text not null,
  merchant text,
  carrier text,
  tracking_number text,
  order_ref text,                     -- numéro de commande chez le marchand
  description text,
  expected_date date,
  status text not null default 'ordered' check (status in ('ordered', 'shipped', 'out_for_delivery', 'delivered')),
  mail_id uuid references mail_messages(id) on delete set null,
  notified_eve_at timestamptz,        -- rappel de la veille envoyé
  notified_day_at timestamptz,        -- rappel du jour envoyé (ou cité dans la to-do du matin)
  received_at timestamptz,            -- marqué reçu par l'utilisateur
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner, dedupe_key)
);
create index if not exists parcels_owner_expected on parcels (owner, expected_date);

-- Brouillons de réponse préparés par Elio. Rien ne part sans un tap de l'utilisateur.
create table if not exists mail_drafts (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  mail_id uuid references mail_messages(id) on delete cascade,
  thread_id text,
  to_addr text not null,
  subject text not null,
  body text not null,
  in_reply_to text,                   -- Message-ID du mail d'origine
  refs text,                          -- en-tête References
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'discarded')),
  gmail_sent_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (mail_id)
);
create index if not exists mail_drafts_owner_status on mail_drafts (owner, status);

-- Accès uniquement par le serveur (service role) : RLS activé, aucune policy.
alter table mail_sync enable row level security;
alter table mail_messages enable row level security;
alter table parcels enable row level security;
alter table mail_drafts enable row level security;
revoke all on table mail_sync, mail_messages, parcels, mail_drafts from anon, authenticated;
