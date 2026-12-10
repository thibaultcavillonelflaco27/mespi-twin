# Plan de développement jusqu’à la soutenance

Le plan prévoit cinq semaines de développement, puis une semaine de recette et de répétition. Les quatre chantiers sont le moteur et les données synthétiques, le serveur et l’horloge, le tableau de bord, et l’avatar avec la voix. Ils convergent vers le même parcours de démonstration.

| Étape | Travail | Critère de validation |
| --- | --- | --- |
| **Semaine 1 — Moteur** | Générer les patients, appliquer les priorités, mobiliser les ressources et gérer les sorties et les transferts. | Un exemple calculé à la main donne les mêmes heures de début de consultation, d’admission et de transfert que le moteur. |
| **Semaine 2 — Simulation visible** | Brancher l’horloge et le tableau de bord. Ajouter la pause, la reprise, la vitesse et les alertes. | La simulation avance automatiquement. La pause fige l’état. Les alertes affichent les bons comptes et se réactivent après une baisse d’occupation sous leur seuil. |
| **Semaine 3 — Comparaison** | Rejouer les mêmes arrivées avec davantage de créneaux. Calculer et afficher les trois indicateurs à un horizon commun. | Les caractéristiques des patients sont identiques dans les deux exécutions et les indicateurs concordent avec le cas de recette. |
| **Semaine 4 — Avatar écrit** | Ajouter la conversation, les prises de parole spontanées et la confirmation de la variante dans le fil. | L’avatar explique les chiffres visibles. « Lance la variante » confirme la proposition active une seule fois. La simulation continue quand le modèle tarde. |
| **Semaine 5 — Voix et intégration** | Brancher la synthèse vocale et répéter le parcours complet. | Les messages affichés sont lus avec le même texte. Une panne de la voix laisse le fil, les alertes et le comparatif utilisables. |
| **Dernière semaine — Répétition** | Choisir une graine testée et vérifier la configuration sur la machine, le réseau et la sortie audio prévus. | Le parcours complet fonctionne deux fois depuis un démarrage à froid et l’équipe sait poursuivre si la voix ou le modèle tarde. |

## Recette du parcours de soutenance

- [ ] Vérifier qu’un patient en *boarding* garde son lit après la libération du médecin, puis que le transfert rend le lit disponible.
- [ ] Faire franchir les seuils de 75 % et de 100 %, et rapprocher les annonces des chiffres et de l’heure affichés.
- [ ] Mettre la simulation en pause, écrire une question à l’avatar et vérifier que sa réponse correspond à l’état figé. Reprendre ensuite la simulation.
- [ ] Accepter une proposition avec « Lance la variante ». Vérifier la réutilisation des mêmes patients et la modification de la seule capacité de transfert.
- [ ] Vérifier le temps cumulé d’attente, le temps cumulé en *boarding* et le nombre de transferts au même horizon. Inclure un patient encore en attente quand le bilan est figé.
- [ ] Confirmer que le texte reste disponible sans audio et que la simulation, les alertes et le bilan fonctionnent lorsque le modèle est indisponible.
