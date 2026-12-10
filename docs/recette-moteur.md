# Cas de recette du moteur

Le service démarre vide à la minute 0, avec **deux lits et un médecin**. Trois créneaux de transfert sont ouverts aux minutes **6, 8 et 11**. Le [test automatisé](../test/simulation.test.mjs) compare les événements et les indicateurs du moteur aux résultats ci-dessous.

| Patient | Arrivée | Gravité | Durée de consultation | Issue |
| --- | ---: | --- | ---: | --- |
| A | 0 | Standard | 2 min | Admission |
| B | 1 | Standard | 2 min | Admission |
| C | 2 | Urgent | 3 min | Admission |
| D | 3 | Urgent | 2 min | Sortie |
| E | 3 | Urgent | 1 min | Sortie |
| R | 3 | Standard | — | Réorientation au tri |

## Chronologie attendue

| Minute | Événements et état du service |
| ---: | --- |
| 0–1 | A commence sa consultation à 0. B arrive à 1 et attend la disponibilité du médecin. |
| 2 | A est admis et conserve son lit. C, plus urgent que B, commence sa consultation dans le deuxième lit. L’occupation atteint 100 %. |
| 3 | D et E rejoignent la file urgente dans cet ordre. R sort du modèle au tri. |
| 5 | C est admis. Le médecin est libre, mais A et C occupent les deux lits en *boarding*. D, E et B attendent. |
| 6 | A est transféré avant C, car sa décision d’admission est plus ancienne. D prend le lit libéré. |
| 8 | D sort, C est transféré, puis E commence sa consultation. |
| 9 | E sort et B commence sa consultation. |
| 11 | B est admis puis prend le créneau de transfert à la même minute. Les deux lits sont libres. |

## Indicateurs calculés à la main

| Horizon simulé | Attente cumulée avant consultation | *Boarding* cumulé | Transferts |
| ---: | --- | --- | ---: |
| 7 min | B attend 6 min, D a attendu 3 min et E attend 4 min. **13 min** | A a attendu 4 min et C attend depuis 2 min. **6 min** | **1** |
| 11 min | B a attendu 8 min, D 3 min et E 5 min. **16 min** | A a attendu 4 min, C 3 min et B 0 min. **7 min** | **3** |

A et C commencent leur consultation à leur arrivée. R est réorienté immédiatement.

## Conventions du moteur

Le moteur traite les événements à la minute simulée. À minute égale, il termine les consultations, applique les transferts, enregistre les arrivées, affecte les consultations, puis calcule l’alerte sur l’occupation résultante. Les arrivées simultanées d’une même gravité suivent leur ordre dans le flux d’entrée. Les admissions simultanées suivent l’ordre de démarrage des consultations. Un créneau vide expire à son heure. Deux créneaux à la même minute permettent deux transferts.

Le générateur d’arrivées utilise une graine reproductible. Les durées, fréquences d’arrivée et probabilités de parcours sont des hypothèses synthétiques de départ pour tester le moteur. Leur réglage pour la soutenance relève de la préparation du scénario de démonstration.
