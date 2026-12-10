# MESPI Twin

MESPI Twin est un projet académique de l’EPISEN (UPEC). Il simule les flux d’un service d’urgences hospitalières et s’appuie sur un avatar conversationnel pour expliquer les situations observées. La simulation utilise des patients synthétiques.

**État du projet** — Le cadrage et l’architecture sont validés. Ce dépôt contient la documentation de départ pour le développement.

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
| [Contribuer](CONTRIBUTING.md) | Organisation des changements et des revues au sein de l’équipe. |

**Équipe** — Bassila, Hajer, Oumaima et Thibault.
