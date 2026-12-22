-- ELIO-49 : ce que la personne est pour l'utilisateur (« Amie », « Frère », « Collègue »…),
-- affiché sous le nom de la fiche. Rempli par Elio quand on dit « ma sœur Léa », modifiable dans l'app.
-- À coller dans Supabase > SQL Editor > New query > Run, après les migrations précédentes.
-- 017 est réservée (chat IA).
alter table people add column if not exists relation_to_me text;

-- Forme courte : 40 caractères au plus (même limite que l'API).
alter table people drop constraint if exists people_relation_to_me_length;
alter table people add constraint people_relation_to_me_length
  check (relation_to_me is null or char_length(relation_to_me) <= 40);
