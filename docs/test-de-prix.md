# Test de prix (/offre)

Une page demande « Tu paierais 5 CHF par mois pour Elio ? ». Elle dit tout de suite qu'Elio n'est pas en vente et que rien n'est à payer.
Un « oui » ouvre la liste d'attente, un « non » demande pourquoi. Rien n'y mène depuis le reste du site : on partage son lien.

## Allumer

1. Coller `server/supabase/migrations/020_price_test.sql` dans Supabase > SQL Editor.
2. Dans Vercel : `PRICE_TEST=5`, avec `NEXT_PUBLIC_WAITLIST=1` déjà en place. Redéployer.
3. Regarder la page avec `/offre?apercu` : rien n'est compté.

`PRICE_TEST=5,10` tire un des deux prix au sort (il faut `LANDING_AB_SALT`), mais demande deux fois plus de visiteurs. Montants
acceptés : 3, 5, 8 et 10. Vider la variable et redéployer éteint la page.

## Partager

Un lien par endroit, pour ne pas mélanger les proches et les inconnus :

- Bio TikTok : `/offre?utm_source=tiktok`
- Bio Instagram : `/offre?utm_source=instagram`
- Affiche ou QR code à l'école : `/offre?utm_source=ecole`
- Amis et famille : `/offre?utm_source=proches` (exclus du résultat)

## Seuils, fixés avant de commencer

Mesure : adresses laissées après un « oui », divisées par les affichages, sans les proches, sur les 300 premiers affichages.

| Résultat sur 300 | Décision |
| --- | --- |
| 15 adresses ou plus (5 %) | Continuer : faire essayer Elio à ces personnes |
| 6 à 14 (2 à 5 %) | Changer la cible ou la promesse, puis refaire le test une fois |
| 5 ou moins (moins de 2 %) | Ne pas construire d'abonnement sur cette offre |

Moins de 300 affichages après quatre semaines : le problème est de trouver des visiteurs, et le prix n'est pas encore testé.

## Lire le résultat

La requête s'arrête au 300e affichage de chaque prix (hors proches). `affichages` sous 300 : le test n'est pas fini.

```sql
with vues as (
  select price_chf, created_at, row_number() over (partition by price_chf order by created_at) as rang
  from price_test_answers where answer = 'vue' and coalesce(source, '') <> 'proches'
), bornes as (
  select price_chf, count(*) as n, case when count(*) = 300 then max(created_at) else 'infinity' end as fin
  from vues where rang <= 300 group by 1
)
select b.price_chf, b.n as affichages, count(w.id) as adresses, round(100.0 * count(w.id) / b.n, 1) as pourcent
from bornes b left join waitlist w
  on w.price_chf = b.price_chf and w.price_consented_at <= b.fin and coalesce(w.source, '') <> 'proches'
group by 1, 2, b.fin order by 1;

select reason, count(*) from price_test_answers
where answer = 'raison' and coalesce(source, '') <> 'proches' group by 1 order by 2 desc;
```

## Limites

- Un « oui » avec une adresse montre un intérêt à ce prix. Seul un vrai paiement prouve qu'on paie.
- Un affichage n'est pas une personne : recharger la page compte deux fois, et fait baisser le taux.
- Qui a refusé la mesure (ou dont le navigateur la refuse) n'est pas compté dans les affichages, mais ses réponses le sont : le taux monte un peu.
- Au 300e affichage, une personne encore en train de répondre n'est pas comptée.
- Une adresse déjà inscrite sur la liste garde sa première provenance.
- Avec deux prix, le tirage change chaque jour : quelqu'un qui revient le lendemain peut voir l'autre.
