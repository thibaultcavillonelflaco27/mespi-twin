# MESPI Twin

MESPI Twin est un projet académique de l’EPISEN (UPEC). Il simule les flux d’un service d’urgences hospitalières et s’appuie sur un avatar conversationnel pour expliquer les situations observées. La simulation utilise des patients synthétiques.

**État du projet** — Le moteur, le serveur local et le tableau de bord de simulation sont disponibles. Le comparatif et l’avatar correspondent aux étapes suivantes.

## Tester dans le navigateur

Avec Node.js 24 ou une version supérieure, depuis la racine du dépôt, lance les commandes suivantes puis ouvre [le tableau de bord local](http://127.0.0.1:5173/). Garde le terminal ouvert pendant le test.

```bash
npm ci
npm run dev
```

1. Choisis la vitesse **×240** et clique sur **Démarrer**. La simulation commence à 08:00 et une seconde réelle représente quatre minutes simulées à cette vitesse.
2. Mets la simulation en pause pendant quelques secondes. L’heure et le plan doivent rester figés. Sélectionne un lit pour voir le patient présent et l’heure de début de son état. Clique sur **Reprendre** pour suivre les nouveaux mouvements.
3. Vérifie le journal des alertes. Le premier seuil de **75 %** apparaît à **08:23** avec **6 lits sur 8** occupés. Le premier seuil de **100 %** apparaît à **09:06** avec **8 lits sur 8** occupés.
4. Clique sur **Arrêter** pour conserver l’état atteint. **Redémarrer** remet l’horloge à 08:00 et rejoue les mêmes arrivées synthétiques.

La démo simule un pic d’arrivées entre 08:00 et 09:30, puis espace les arrivées en journée et le soir. Ces rythmes sont des hypothèses synthétiques de démonstration. La file continue d’évoluer selon les arrivées, la prise en charge et les transferts.

Le plan est schématique. Chaque box affiche un lit attribué par le moteur. Un patient admis garde ce lit jusqu’au transfert. La chronologie permet de retrouver les mouvements visibles sur le plan.

## Vérifier le moteur en local

Depuis la racine du dépôt, après avoir installé les dépendances :

```bash
npm test
npm run typecheck
npm run build
```

## Démonstration de soutenance

1. Démarrer la simulation et observer les files, les médecins disponibles et l’occupation des lits. Le tableau de bord signale les seuils de 75 % et de 100 %.
2. Mettre la simulation en pause et demander à l’avatar pourquoi la file s’allonge. Il répond par écrit et à l’oral à partir des chiffres affichés. Un patient admis peut continuer à occuper un lit aux urgences en attendant son transfert, une situation appelée *boarding*.
3. Accepter une proposition de capacité de transfert en écrivant **« Lance la variante »**. Le moteur rejoue les mêmes arrivées et caractéristiques des patients avec la capacité proposée.
4. Comparer les deux exécutions au même instant simulé en examinant le temps cumulé d’attente avant consultation, le temps cumulé en *boarding* et le nombre de transferts effectués.

## Documentation

| Document | Contenu |
| --- | --- |
| [Contexte et décisions](contexte.md) | Règles de modélisation, fonctionnement de l’avatar, budget et état d’avancement. |
| [Architecture technique](docs/architecture.md) | Responsabilités des modules, déroulement d’une simulation et intégration de l’avatar. |
| [Plan de développement](docs/plan-de-developpement.md) | Étapes et critères de vérification jusqu’à la soutenance. |
| [Cas de recette du moteur](docs/recette-moteur.md) | Chronologie et indicateurs calculés à la main. |
| [Contribuer](CONTRIBUTING.md) | Organisation des changements et des revues au sein de l’équipe. |

**Équipe** — Bassila, Hajer, Oumaima et Thibault.
