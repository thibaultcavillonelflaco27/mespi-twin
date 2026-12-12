# Contexte du projet : MESPI Twin

## Présentation

MESPI Twin est un projet académique mené en 3e année de cycle ingénieur à l'EPISEN (UPEC). Le projet développe un **Process Twin** qui simule les flux de patients, les files et les ressources d'un seul service d'urgences hospitalières. Un avatar IA conversationnel observe le service simulé et aide un responsable de service à comprendre les situations et à explorer l'effet d'une modification de capacité.

- **Équipe :** Bassila, Hajer, Oumaima, Thibault
- **Soutenance finale :** prévue autour de février
- **Objectif de soutenance :** montrer comment une saturation des lits se forme, l'expliquer avec l'avatar, puis observer l'effet d'une augmentation de la capacité de transfert vers l'hospitalisation.

## Domaines couverts

- Architecture de jumeau numérique
- Intégration IA / LLM
- Modélisation des processus d'un service d'urgences
- Conformité RGPD en contexte de santé
- Livrables de gestion de projet (rapport, budget, planning)

## Règles de modélisation

Le simulateur génère les événements au fil de l'exécution à partir de données entièrement synthétiques. Il génère les arrivées et attribue à chaque patient une gravité et une durée de consultation tirée selon une distribution propre à sa gravité. Avant sa prise en charge, chaque patient est affecté à l'une des trois issues possibles (réorientation au tri, sortie après consultation ou admission après consultation). Les patients critiques restent dans le parcours des urgences. Les patients réorientés au tri sortent du modèle.

La file de consultation est ordonnée par gravité (critique, urgent, standard), puis par ordre d'arrivée à gravité égale. La consultation commence lorsqu'un médecin et un lit sont disponibles. Chaque médecin traite un patient à la fois et mène sa consultation jusqu'à son terme. Le médecin se libère à la fin de la consultation. Le lit se libère à ce moment si le patient sort après consultation.

Si une admission est décidée, le patient entre en *boarding* et garde son lit aux urgences jusqu'au transfert. Un patient qui attend le début de sa consultation est comptabilisé dans la file avant consultation. L'hospitalisation en aval est représentée par un calendrier unique de créneaux externes. À chaque créneau disponible, le transfert revient au patient dont la décision d'admission est la plus ancienne. Le transfert libère son lit et marque sa sortie du modèle. La période de *boarding* correspond à l'intervalle entre la décision d'admission et le transfert. [Définition de l'ACEP](https://www.acep.org/siteassets/uploads/uploaded-files/acep/advocacy/state-issues/crowding/va-doh-boarding-guidance-for-hospitals-sep2010.pdf#page=1)

## Exécution et tableau de bord

L'utilisateur démarre la simulation, choisit sa vitesse et peut la mettre en pause, la reprendre ou l'arrêter. L'horloge simulée avance en continu entre les événements. Le moteur applique chaque événement à l'heure prévue. Pendant une pause, l'heure et l'état du service sont figés et l'utilisateur peut continuer à interroger l'avatar. Dès que l'utilisateur clique sur « Démarrer », le moteur génère la simulation selon ses paramètres internes.

Le tableau de bord réunit l'heure simulée, la file avant consultation par gravité, le nombre de lits occupés et disponibles, la répartition des lits entre patients en consultation et patients en *boarding*, les médecins disponibles et le fil de conversation. Le moteur alimente le tableau de bord et l'avatar avec les mêmes données horodatées.

## Avatar conversationnel et alertes

L'utilisateur écrit à l'avatar dans le fil de conversation. L'avatar affiche et lit à voix haute le même message, qu'il s'agisse d'une réponse ou d'une intervention spontanée. Un contrôle permet de couper le son. Le fil reste consultable pendant la session et conserve les questions, les réponses, les annonces spontanées et les variantes validées. Les messages de l'avatar sont horodatés selon l'heure simulée pertinente.

Le moteur applique les règles, calcule les indicateurs et déclenche les alertes. Le franchissement de **75 % d'occupation des lits** déclenche un avertissement. L'atteinte de **100 %** déclenche une alerte même si personne n'attend encore une consultation. Si les deux seuils sont franchis au même instant, seule l'occupation complète est annoncée. Chaque seuil se réactive lorsque l'occupation repasse en dessous. Les alertes du moteur s'affichent immédiatement sur le tableau de bord.

L'avatar annonce les alertes et peut intervenir de lui-même lorsqu'il observe un changement qu'il juge pertinent. Il reçoit l'état courant, les changements récents et ses interventions précédentes pour éviter les répétitions. Ses explications portent sur les files, les ressources et les effets des variantes à l'échelle du service, à partir des chiffres et événements fournis par le moteur. Il indique quand une information est indisponible. Si une annonce arrive après l'événement, elle précise l'heure simulée à laquelle celui-ci s'est produit. Le texte d'une réponse s'affiche dès qu'il est disponible et la lecture audio peut suivre.

Une projection à 30 minutes simulées estime les prochains franchissements de 75 % et 100 % d'occupation. Elle utilise les mêmes règles et événements synthétiques que le scénario affiché, dans une exécution indépendante de l'horloge du tableau de bord. La mascotte peut annoncer le risque et son heure projetée avant le franchissement. Le tableau de bord affiche les projections près de l'occupation actuelle et consigne les franchissements constatés dans le journal d'alertes.

## Variantes et comparaison

Lors d’une projection d’occupation, l’avatar peut proposer de tester un créneau de transfert supplémentaire. L’utilisateur peut aussi lui demander une proposition. Il valide en écrivant **« Lance la variante »** pendant que la simulation tourne ou pendant une pause.

Le moteur compare deux trajectoires sur les 60 prochaines minutes simulées à partir de l’état au moment de la confirmation. Les trajectoires partagent les mêmes arrivées, gravités, durées et issues. La variante ajoute un créneau, placé dès qu’un patient est en attente de transfert dans la projection de référence si l’occasion se présente sur la période. Le service principal conserve sa trajectoire et son horloge.

Le comparatif indique l’heure du créneau et affiche immédiatement le temps avec tous les lits occupés, les temps cumulés avant consultation et en attente de transfert, ainsi que le nombre de transferts. Les compteurs portent sur la période projetée. L’utilisateur peut demander un nouveau test à mesure que la situation évolue.

## Préparation de la soutenance

Le scénario principal montre des arrivées qui font monter l'occupation, des créneaux de transfert rares pendant l'accumulation des admissions et une comparaison avec une capacité de transfert accrue. L'équipe répète une exécution reproductible qui atteint les deux seuils. Elle peut réutiliser une graine déjà testée, les événements restant générés pendant l'exécution. Le rapport documente les hypothèses relatives aux arrivées, à la gravité, aux durées de consultation et aux admissions.

Un petit cas de recette calculable à la main vérifie qu'un patient admis conserve son lit lorsqu'aucun créneau n'est disponible et que son transfert libère le lit. L'équipe contrôle les heures de transfert, le franchissement des seuils, les indicateurs comparatifs et les chiffres annoncés par l'avatar.

## Stack technique

| Brique | Choix |
|---|---|
| LLM | Mistral AI (API), ou Mistral 7B en local via Ollama |
| Synthèse vocale (TTS) | Voix française de macOS (Thomas par défaut si disponible) ou du navigateur via Web Speech. La lecture est active par défaut et se déclenche après la première interaction avec la page. |
| Hébergement envisagé | VPS Scaleway START-2-S (hypothèse du devis : 2 vCPU, 2 Go RAM, 30 Go NVMe, 6,99 €/mois) |
| Exposition en développement | Cloudflare Tunnel |
| Génération de documents Word | Bibliothèque Node.js `docx` |

Le moteur, le tableau de bord et le calcul des comparaisons peuvent fonctionner localement et indépendamment des services conversationnels et vocaux. Le modèle conversationnel peut être configuré côté serveur. La lecture audio utilise la synthèse du navigateur après activation par l'utilisateur. L'équipe retiendra pour la soutenance la configuration qui aura passé une répétition complète sur la machine et le réseau prévus.

La soutenance repose sur des données synthétiques. La localisation d'hébergement envisagée en France pour Mistral AI figure parmi les arguments initiaux présentés au jury et aux partenaires institutionnels.

## Budget

| Option | Contenu | Coût |
|---|---|---|
| A : gratuit et local | Ollama, Mistral 7B, Piper TTS, Cloudflare Tunnel | 0 € |
| B : API cloud | Mistral Large 2, ElevenLabs, VPS Scaleway | environ 61 à 163 € selon les crédits étudiants |

**Stratégie hybride** — Développer et tester gratuitement en local, avec la possibilité d'activer les API payantes pour la démo finale et la soutenance selon les résultats de la répétition.

## Avancement

Le jalon 2 (période allant jusqu'à mi-mai) est passé.

Livrables réalisés :

- Diagramme de Gantt (HTML, Excel, PDF A3 paysage)
- Graphe MPM avec chemin critique (39 jours) et marges par tâche
- Sections du rapport : contexte, distinction des rôles de l'IA, solution proposée (données et traitements), diagrammes MCD et MCT
- Devis au format Word, recalibré pour un contexte étudiant
- Lettre de justification du budget (environ 1,5 page) adressée à l'administration de l'école

## Conventions de travail

- Travail et livrables en français
- Paragraphes rédigés, plutôt que des listes, pour les parties narratives du rapport
- Formats exportables : Word, PDF, Excel, HTML
- Vérifier les redondances entre sections et indiquer où placer tout nouveau contenu
- Calibrer les livrables pour un projet étudiant, et non pour une entreprise
