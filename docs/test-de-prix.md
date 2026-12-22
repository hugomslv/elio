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

```sql
with vues as (
  select price_chf, count(*) as n from price_test_answers
  where answer = 'vue' and coalesce(source, '') <> 'proches' group by 1
), oui as (
  select price_chf, count(*) as n from waitlist
  where price_chf is not null and coalesce(source, '') <> 'proches' group by 1
)
select v.price_chf, v.n as affichages, coalesce(o.n, 0) as adresses, round(100.0 * coalesce(o.n, 0) / v.n, 1) as pourcent
from vues v left join oui o using (price_chf) order by 1;

select reason, count(*) from price_test_answers
where answer = 'raison' and coalesce(source, '') <> 'proches' group by 1 order by 2 desc;
```

## Limites

- Un « oui » avec une adresse montre un intérêt à ce prix. Seul un vrai paiement prouve qu'on paie.
- Un affichage n'est pas une personne : recharger la page compte deux fois, et fait baisser le taux.
- Qui a refusé la mesure (ou dont le navigateur la refuse) n'est pas compté dans les affichages, mais ses réponses le sont : le taux monte un peu.
- Une adresse déjà inscrite sur la liste garde sa première provenance.
- Avec deux prix, le tirage change chaque jour : quelqu'un qui revient le lendemain peut voir l'autre.
