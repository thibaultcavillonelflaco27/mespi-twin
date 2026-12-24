# Plan de développement jusqu’à la soutenance

MESPI Twin simule les flux d’un service d’urgences sur une journée synthétique. Le parcours de soutenance suit une décision depuis l’observation du service jusqu’à la comparaison de ses effets sur le plan, puis ouvre le rapport de validation du modèle.

| Étape | État | Critère de recette |
| --- | --- | --- |
| Moteur et tableau de bord | Livré | Le cas calculé à la main retrouve les heures de prise en charge, d’admission et de transfert. L’horloge, la pause et le journal des seuils fonctionnent. |
| Mascotte et aide à la décision | Livré | Le chat explique l’état affiché. La voix et les alertes suivent l’horloge simulée. L’atelier compare trois options sur 50 futurs avec les mêmes arrivées. |
| Relecture et retour au choix | Livré | Une journée de 08:00 à 08:00 le lendemain peut être rejouée ou consultée à une heure précise. Revenir au point de décision restaure l’état des patients et des ressources. |
| Parcours détaillé des urgences | Livré | Le plan représente le tri, la consultation, l’attente des résultats et leur lecture. Les relèves modifient les effectifs. Un transfert exige à la fois un créneau et une place libre en hospitalisation. |
| Comparaison sur deux plans | Livré | L’essai et la référence partent du même état et reçoivent les mêmes arrivées. Ils avancent à la même heure et affichent les écarts sur les files, les lits et les transferts. |
| Validation sur une journée synthétique | Livré | Le rapport compare l’occupation, les délais par priorité, les transferts et les heures de saturation à une référence synthétique fixe définie séparément. |
| Recette et répétition de soutenance | À exécuter sur la machine de présentation | L’équipe déroule la checklist depuis un démarrage à froid et sait poursuivre avec le chat écrit si la lecture audio est indisponible. |

## Checklist de recette pour la soutenance

### Avant la présentation

- [ ] Depuis la racine du dépôt, exécuter `npm ci`, `npm test`, `npm run typecheck`, `npm run build` et `npm run test:e2e`. Si Chromium manque, l’installer avec `npx playwright install chromium --only-shell`.
- [ ] Démarrer avec `npm run dev` et ouvrir l’adresse indiquée dans le terminal. Vérifier que l’accueil affiche **Rejouer une journée synthétique** et **Valider une journée synthétique**.
- [ ] Faire une répétition sur la machine et la sortie audio prévues. Vérifier que la mascotte répond par écrit avec la voix coupée, puis qu’une réponse est audible après réactivation, lorsque le navigateur l’autorise.

### Rejouer la journée et lire le plan

- [ ] Ouvrir **Rejouer une journée synthétique**. À **08:00:00**, la journée est en pause et le plan affiche **1 patient en cours de tri**.
- [ ] Saisir **08:32** dans **Aller à**, puis cliquer sur **Afficher cette heure**. Sélectionner un lit **En attente de résultats**. Vérifier dans le bandeau l’identité du patient et l’heure de début de son état. Le patient garde son lit pendant cette attente.
- [ ] Pendant la répétition, aller à **22:00** et vérifier la relève de nuit. Trois médecins et un infirmier de tri sont prévus. La prochaine relève est à **08:00 J+1**, avec **6 médecins et 2 infirmiers au tri**.

### Comparer deux trajectoires au même instant

- [ ] Revenir à **09:06** avec **Aller à**. Repérer **P8 au lit 07**, en attente de transfert. Dans **Délai du transfert**, garder **1 min**, puis cliquer sur **Demander un transfert**.
- [ ] À **09:06**, vérifier que les deux plans sont identiques et que les écarts sont à zéro.
- [ ] Cliquer sur **Avancer d’une minute**. À **09:07**, P8 libère le **lit 07** dans l’essai. Il l’occupe encore dans la référence. Vérifier le soulignement du numéro de lit sur les deux plans et les chiffres ci-dessous.
- [ ] Cliquer sur **Revenir à 09:06**. Vérifier que P8 occupe de nouveau le lit 07. Choisir **Ajouter un médecin** puis avancer d’une minute. À **09:07**, l’essai affiche **2 médecins disponibles sur 7** et le lit 07 reste occupé dans les deux plans.
- [ ] Pour vérifier un écart de file, revenir au point de décision, aller à **12:31** et demander un transfert à **1 min**. À **12:32**, vérifier l’écart de **−1 patient en attente de consultation** dans l’essai.
- [ ] Pour montrer la contrainte d’hospitalisation, revenir au point de décision, aller à **10:20** et demander un transfert à **1 min**. À **10:21**, l’hospitalisation est complète et le créneau ajouté reste inutilisé. Vérifier que le tableau affiche **0** transfert supplémentaire par rapport à la référence.

| À 09:07 après la demande de transfert à 09:06 | Essai | Référence | Écart |
| --- | ---: | ---: | ---: |
| Patients en attente de transfert | 0 | 1 | −1 |
| Lits occupés aux urgences | 6 | 7 | −1 |
| Transferts depuis le début de l’essai | 1 | 0 | +1 |

### Vérifier le rapport de validation

- [ ] Cliquer sur **Arrêter**, puis sur **Valider une journée synthétique**. Vérifier que le rapport couvre **08:00 à 08:00 J+1** et affiche les valeurs attendues ci-dessous.
- [ ] Déplier **Voir les écarts par heure** et vérifier la présence des **24 tranches horaires**. Ouvrir la liste des horaires de saturation de la simulation et repérer le premier épisode, **09:43–09:45**.
- [ ] Expliquer que l’écart correspond à **simulation moins référence**. Les délais médians couvrent les patients dont la première consultation commence pendant la journée. Le rapport évalue les calculs face à une référence synthétique. L’évaluation de la fidélité à un service réel nécessiterait des données de ce service.

| Indicateur sur 24 heures | Simulation | Référence synthétique | Écart |
| --- | ---: | ---: | ---: |
| Occupation moyenne des lits | 94,7 % | 89,7 % | +5 points |
| Délai médian avant consultation · critique | 12 min | 11 min | +1 min |
| Délai médian avant consultation · urgente | 6 min | 9 min | −3 min |
| Délai médian avant consultation · standard | 104,5 min | 96 min | +8,5 min |
| Transferts | 32 | 34 | −2 |
| Premier épisode à 100 % | 09:43 | 09:51 | −8 min |
| Durée cumulée à 100 % | 1 101 min | 695 min | +406 min |

Le [cas de recette du moteur](recette-moteur.md) détaille les règles vérifiées à la main. Le [README](../README.md) regroupe les commandes et les autres parcours de démonstration.
