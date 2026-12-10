# Contribuer à MESPI Twin

Le [contexte du projet](contexte.md) rassemble les décisions validées. Le [plan de développement](docs/plan-de-developpement.md) indique les étapes et leurs critères de vérification.

1. Créer une branche à partir de `main`, par exemple `feat/moteur-simulation`.
2. Regrouper les changements autour d’un comportement vérifiable. Lorsqu’une règle de simulation évolue, mettre à jour le cadrage et le cas de recette correspondant.
3. Ouvrir une pull request vers `main`. Décrire le changement, les vérifications faites et les décisions qui restent à prendre.
4. Demander une relecture à un membre de l’équipe. Après intégration, vérifier le comportement sur `main` si le changement touche le parcours de démo.

Les exemples, tests et démonstrations utilisent des données patient synthétiques. Les clés des fournisseurs IA et vocaux restent dans la configuration locale, hors du dépôt.
