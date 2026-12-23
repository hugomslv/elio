-- ELIO-55 : météo et train dans le brief du matin.
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.

-- Ville de l'utilisateur (« Fribourg ») et ses coordonnées, remplies au géocodage (Open-Meteo).
alter table profiles add column if not exists home_place text;
alter table profiles add column if not exists home_lat double precision;
alter table profiles add column if not exists home_lon double precision;
-- Trajet habituel en train : gares de départ et d'arrivée (« Fribourg » → « Lausanne »).
alter table profiles add column if not exists commute_from text;
alter table profiles add column if not exists commute_to text;
