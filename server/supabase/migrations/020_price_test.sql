-- Test de prix du site public (/offre, voir docs/test-de-prix.md). Aucun paiement.
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.

-- Une ligne par affichage ou réponse, sans rien qui désigne la personne (ni e-mail, ni IP, ni identifiant).
create table if not exists price_test_answers (
  id bigint generated always as identity primary key,
  price_chf numeric(5, 2) not null,
  answer text not null check (answer in ('vue', 'oui', 'non', 'raison')),
  reason text,
  source text,
  created_at timestamptz not null default now()
);

-- Accès uniquement par le serveur (service role) : RLS activé, aucune policy.
alter table price_test_answers enable row level security;
revoke all on table price_test_answers from anon, authenticated;

-- Prix auquel la personne a dit oui avant de laisser son adresse. Vide pour une inscription normale.
alter table waitlist add column if not exists price_chf numeric(5, 2);
-- Accord donné sur /offre (version du texte et date), à part du premier accord d'une adresse déjà inscrite.
alter table waitlist add column if not exists price_consent_version text;
alter table waitlist add column if not exists price_consented_at timestamptz;
