# MESPI Twin

MESPI Twin est un projet académique de l’EPISEN (UPEC). Il simule les flux d’un service d’urgences hospitalières et s’appuie sur un avatar conversationnel pour expliquer les situations observées. La simulation utilise des patients synthétiques.

**État du projet** — Le moteur, le plan animé, la comparaison et la mascotte avec son chat écrit et sa voix sont disponibles.

## Tester dans le navigateur

Avec Node.js 24 ou une version supérieure, depuis la racine du dépôt, lance les commandes suivantes puis ouvre [le tableau de bord local](http://127.0.0.1:5173/). Garde le terminal ouvert pendant le test.

```bash
npm ci
npm run dev
```

1. Dans **Préparer le service**, choisis les lits ouverts, les médecins en poste et la cadence des transferts. Pour reproduire les résultats ci-dessous, clique sur **Utiliser les valeurs de démo**, règle la vitesse sur **×240** et clique sur **Lancer la simulation**. Le service démarre à 08:00 et une seconde réelle représente quatre minutes simulées à cette vitesse.
2. Mets la simulation en pause pendant quelques secondes. L’heure et le plan doivent rester figés. Sélectionne un lit pour voir son état dans le bandeau en haut du plan. Clique sur **Reprendre** pour suivre les nouveaux mouvements. Le bandeau suit l’état du lit sélectionné pendant la simulation.
3. Vérifie le journal des alertes. Le premier seuil de **75 %** apparaît à **08:23** avec **6 lits sur 8** occupés. Le premier seuil de **100 %** apparaît à **09:06** avec **8 lits sur 8** occupés.
4. Clique sur **Arrêter**. Tu peux revoir la dernière simulation ou en lancer une nouvelle à 08:00. Le formulaire reprend tes réglages.

La démo simule un pic d’arrivées entre 08:00 et 09:30, puis espace les arrivées en journée et le soir. Ces rythmes sont des hypothèses synthétiques de démonstration. La file continue d’évoluer selon les arrivées, la prise en charge et les transferts.

Sous l’horloge, la projection indique combien de **50 futurs synthétiques** atteignent au moins 75 % ou 100 % d’occupation dans les **30 minutes** qui suivent l’heure de calcul affichée. Elle est recalculée toutes les cinq minutes simulées et à la mise en pause. La mascotte peut alerter à partir de **5 futurs sur 50** pour la saturation et de **15 sur 50** pour le seuil de 75 %. Les rappels pour un même seuil sont espacés d’au moins 30 secondes réelles.

Le plan est schématique. Chaque box affiche un lit attribué par le moteur. Un patient admis garde ce lit jusqu’au transfert. La chronologie permet de retrouver les mouvements visibles sur le plan.

## Rejouer une journée et essayer une décision

1. Depuis l’accueil, clique sur **Rejouer une journée synthétique**. La journée couvre 24 heures à partir de 08:00. Tu peux reprendre la lecture, avancer par minute ou saisir une heure dans **Aller à** et cliquer sur **Afficher cette heure**.
2. À **09:06**, choisis **Demander un transfert** avec un délai de 1 minute. Clique sur **Avancer d’une minute**. À 09:07, P8 est transféré et libère le lit 07.
3. Clique sur **Revenir à 09:06**. Le lit 07 est de nouveau occupé par P8. Essaie **Ajouter un médecin** et avance d’une minute. Le service compte 2 médecins disponibles sur 7, tandis que le lit 07 reste occupé.
4. À **10:20**, teste un autre créneau à 1 minute. L’hospitalisation est complète et le créneau de 10:21 ne déclenche aucun transfert. Les patients concernés gardent leur lit aux urgences.

Les essais repartent du même état et utilisent les mêmes arrivées. Chaque essai s’arrête après une heure simulée ou à la fin de la journée si elle intervient avant.

Pendant un essai, le plan de la référence et celui de l’essai avancent à la même heure. Le tableau affiche l’écart entre les deux sur les files, les lits occupés et les transferts depuis la décision. Le numéro d’un lit est souligné en pointillés si son occupant ou l’état de son occupant diffère entre les deux plans. Sur mobile, les liens d’accès permettent de passer d’un plan à l’autre.

La journée synthétique comprend un tri infirmier avant la consultation. Certains patients gardent leur lit pendant l’attente des résultats, puis un médecin les examine avant de décider de la suite. Les effectifs changent à **08:00**, **14:00** et **22:00**. Les prises en charge entamées continuent pendant la relève. L’hospitalisation dispose d’un ensemble de quatre places, occupées jusqu’à des sorties simulées. Les durées, effectifs et capacités sont des hypothèses de démonstration.

## Valider une journée synthétique

Depuis l’accueil, clique sur **Valider une journée synthétique**. Le rapport compare les 24 heures du parcours détaillé à une référence synthétique fixe définie séparément. Il affiche l’occupation moyenne et horaire, le délai médian de l’arrivée à la première consultation pour chaque priorité, le total des transferts et les heures de saturation à 100 %.

Les écarts correspondent à la simulation moins la référence. Les effectifs affichés sous les délais comptent les patients dont la consultation commence pendant la journée. Cette recette vérifie la comparaison et la cohérence des calculs sur des données synthétiques.

## Tester la comparaison

1. À l’accueil, choisis un des trois cas en pause. Pendant une simulation libre, **Comparer les options** fige le service à la minute en cours.
2. Choisis le délai du créneau de transfert supplémentaire (1, 15, 30 ou 45 minutes), puis clique sur une action. Le choix sert à comparer les résultats. **Reprendre** continue la simulation d’origine.
3. Observe les deux files. Pour chaque action, TWIN compte les scénarios où le temps cumulé baisse, reste identique ou augmente par rapport à l’organisation actuelle. La médiane porte sur les 50 écarts calculés par paire. La synthèse privilégie la file avant consultation, sauf si elle est vide et que des patients attendent un transfert. Sur mobile, une carte par option présente la part des futurs sans saturation et les indicateurs de la trajectoire de démonstration.
4. Clique sur **Revoir les choix** pour changer le délai et sélectionner une action. **Arrêter** permet d’essayer un autre cas. Le chat peut aussi lancer un comparatif avec le créneau fixé à la minute suivante.

Le renfort prend des consultations pendant 30 minutes dès la minute suivante et termine celle qui est en cours à son départ. Le transfert offre une place en plus, même si un créneau habituel tombe à la même minute. La place expire si personne ne peut être transféré.

Le comparatif génère **50 futurs synthétiques** à partir de la situation en cours. Les arrivées déjà observées et les patients présents sont conservés. Dans chaque futur, les trois options partagent les mêmes nouveaux patients, leurs heures d’arrivée et leurs caractéristiques. L’heure du créneau ajouté et celle du renfort sont fixées avant les tirages et affichées dans le tableau. Les fréquences sont reproductibles pour la même situation.

Les résultats qui suivent concernent la seule trajectoire de démonstration, avec le délai de transfert réglé sur **1 minute**. Choisis **09:06**. Le créneau ajouté ramène l’attente cumulée de transfert de **247 à 188 min**, tandis que le renfort laisse cette valeur à 247 min. Pour tester une autre situation, démarre avec **8 lits, 2 médecins et un créneau toutes les 35 minutes**, puis mets en pause à **08:12**. Le renfort ramène l’attente cumulée avant consultation de **351 à 250 min**. Elle atteint 351 min dans le scénario de transfert supplémentaire.

## Tester la mascotte et le chat

La mascotte fait coucou jusqu’à ton premier message. Fais-la glisser pour la placer sur l’écran, puis clique dessus pour ouvrir le fil. Démarre la simulation et demande **« Pourquoi la file s’allonge ? »** ou **« Combien de lits sont occupés ? »**. Les réponses et les annonces du chat comportent l’heure simulée utilisée. La mascotte adopte une expression de vigilance à 75 % d’occupation et une expression de saturation à 100 %.

Le mode local répond aux questions courantes sans clé, comme **« Combien de personnes patientent ? »**, **« Qui occupe le lit 06 ? »** ou **« Où est le patient P7 ? »**. Une relance comme **« Et maintenant ? »** reprend le dernier sujet reconnu dans l’exécution affichée. Pour reconnaître davantage de formulations, copie `.env.example` vers `.env.local`, configure `MESPI_MISTRAL_API_KEY`, puis redémarre le serveur. Seules les questions que le mode local ne reconnaît pas sont transmises à Mistral pour déterminer leur sujet. Les chiffres des réponses proviennent toujours du moteur.

## Tester la voix

1. La voix est active par défaut. Démarre la simulation ou pose une question pour autoriser la lecture lors du premier clic. La mascotte peut parler même lorsque le fil est fermé.
2. Quand plusieurs voix françaises sont disponibles, le menu en haut de la page permet d’en choisir une. Le choix s’applique à partir du prochain message.
3. Clique sur **Couper le son** pendant une lecture. La voix s’arrête immédiatement. À la réactivation, les prochains messages reprennent la parole directement.

Sur macOS, la lecture privilégie la voix française **Thomas** de l’appareil quand elle est disponible. La synthèse du navigateur prend le relais sur les autres appareils. La mascotte espace les annonces d’un même seuil de 15 secondes réelles, même en mode accéléré. Le tableau de bord conserve tous les franchissements. Mettre la simulation en pause ou l’arrêter coupe la lecture et efface les annonces en attente.

Pour tester la lecture à vitesse élevée, enchaîne plusieurs questions pendant que la mascotte parle. Elle termine sa phrase puis donne la priorité à la dernière réponse. Une annonce automatique en attente peut être remplacée par une alerte plus importante. Elle expire après 8 secondes réelles, au-delà de 6 minutes simulées ou dès que le seuil annoncé cesse d’être pertinent. Le fil conserve les réponses et les annonces écartées à l’oral.

## Vérifier le moteur en local

Depuis la racine du dépôt, après avoir installé les dépendances :

```bash
npm test
npm run typecheck
npm run build
```

Pour lancer les parcours automatisés dans Chromium, installe le navigateur une première fois avec `npx playwright install chromium --only-shell`, puis exécute `npm run test:e2e`. Les tests lancent leur propre serveur local pour vérifier le comparatif, son affichage mobile et la sélection d’un lit dans un service de 64 lits.

## Démonstration de soutenance

1. Ouvrir le cas de **08:12**. Demander au jury quelle ressource manque et lui laisser choisir une action. Observer aussi le temps attendu pour un transfert.
2. Cliquer sur **Arrêter**, puis ouvrir **09:06**. Comparer les effets du transfert après 1 et 30 minutes en conservant la même situation de départ.
3. Essayer **12:31**. Expliquer comment la file peut diminuer alors que tous les lits restent occupés. Demander à la mascotte « Pourquoi P47 attend-il ? ».

Ces exercices utilisent des patients synthétiques. Les scénarios partagent l’historique, y compris les durées et issues simulées des consultations commencées. L’utilité pour des professionnels reste à évaluer avec eux.

## Documentation

| Document | Contenu |
| --- | --- |
| [Contexte et décisions](contexte.md) | Règles de modélisation, fonctionnement de l’avatar, budget et état d’avancement. |
| [Architecture technique](docs/architecture.md) | Responsabilités des modules, déroulement d’une simulation et intégration de l’avatar. |
| [Plan de développement](docs/plan-de-developpement.md) | Étapes et critères de vérification jusqu’à la soutenance. |
| [Cas de recette du moteur](docs/recette-moteur.md) | Chronologie et indicateurs calculés à la main. |
| [Contribuer](CONTRIBUTING.md) | Organisation des changements et des revues au sein de l’équipe. |

**Équipe** — Bassila, Hajer, Oumaima et Thibault.
