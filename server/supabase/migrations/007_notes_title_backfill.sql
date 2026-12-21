-- ELIO-9 : le titre déduit du texte est maintenant stocké dans notes.title à la création et à la modification,
-- pour que la résolution des liens et le graphe ne chargent plus le texte complet de toutes les notes.
-- Ce script remplit le titre des anciennes notes avec la même règle que deducedTitle (lib/links.ts) :
-- première ligne non vide, sans # au début, [[Cible|alias]] -> alias, [[Cible]] -> Cible, 80 caractères au plus.
-- À coller dans Supabase > SQL Editor après les migrations précédentes. Sans effet si on le relance.

with first_line as (
  select n.id,
    (select regexp_replace(l, '^\s+|\s+$', '', 'g')
       from unnest(string_to_array(n.text, E'\n')) with ordinality as t(l, i)
      where l ~ '\S'
      order by i
      limit 1) as line
  from notes n
  where n.title is null or n.title !~ '\S'
),
cleaned as (
  select id,
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(line, '^#+\s*', ''),
          '\[\[([^]|]+)\|([^]]+)\]\]', '\2', 'g'),
        '\[\[([^]]+)\]\]', '\1', 'g'),
      '^\s+|\s+$', '', 'g') as title
  from first_line
  where line is not null
)
update notes n
set title = case
  when char_length(c.title) > 80 then regexp_replace(left(c.title, 79), '\s+$', '') || '…'
  else c.title
end
from cleaned c
where n.id = c.id and c.title <> '';
