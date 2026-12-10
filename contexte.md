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

L'utilisateur écrit à l'avatar dans le fil de conversation. L'avatar affiche et lit à voix haute le même message, qu'il s'agisse d'une réponse ou d'une intervention spontanée. Un contrôle permet de couper le son. Le fil reste consultable pendant la session et conserve les questions, les réponses, les annonces spontanées et les variantes validées. Les messages de l'avatar sont associés à leur scénario et à l'heure simulée pertinente.

Le moteur applique les règles, calcule les indicateurs et déclenche les alertes. Le franchissement de **75 % d'occupation des lits** déclenche un avertissement. L'atteinte de **100 %** déclenche une alerte même si personne n'attend encore une consultation. Si les deux seuils sont franchis au même instant, seule l'occupation complète est annoncée. Chaque seuil se réactive lorsque l'occupation repasse en dessous. Les alertes du moteur s'affichent immédiatement sur le tableau de bord.

L'avatar annonce les alertes et peut intervenir de lui-même lorsqu'il observe un changement qu'il juge pertinent. Il reçoit l'état courant, les changements récents et ses interventions précédentes pour éviter les répétitions. Ses explications portent sur les files, les ressources et les effets des variantes à l'échelle du service, à partir des chiffres et événements fournis par le moteur. Il indique quand une information est indisponible. Si une annonce arrive après l'événement, elle précise l'heure simulée à laquelle celui-ci s'est produit. Le texte d'une réponse s'affiche dès qu'il est disponible et la lecture audio peut suivre.

## Variantes et comparaison

L'avatar peut proposer une variante chiffrée, par exemple ajouter deux créneaux de transfert par heure. Il choisit les paramètres de la variante et l'utilisateur la valide en écrivant **« Lance la variante »** dans le fil. Le moteur lance alors la variante et applique les valeurs proposées.

La variante repart du même état initial. Le moteur réutilise la graine enregistrée pour générer les mêmes arrivées, gravités, durées de consultation et issues de prise en charge. La variante de soutenance modifie uniquement la capacité de transfert vers l'hospitalisation. Le nombre de lits et de médecins aux urgences est identique dans les deux exécutions. La variante se déroule à l'écran avec sa propre horloge et le bilan de référence reste consultable.

Les deux exécutions sont comparées au même point de mesure, fixé à l'avance, par exemple après huit heures simulées. Le tableau de bord affiche côte à côte le temps cumulé d'attente avant consultation, le temps cumulé en *boarding* et le nombre de transferts effectués. Les temps cumulés incluent l'attente déjà écoulée des patients encore présents au point de mesure. Le bilan reste figé après ce point, tandis que le service continue à générer des arrivées et à évoluer. L'avatar peut commenter le comparatif de sa propre initiative ou à la demande de l'utilisateur.

## Préparation de la soutenance

Le scénario principal montre des arrivées qui font monter l'occupation, des créneaux de transfert rares pendant l'accumulation des admissions et une comparaison avec une capacité de transfert accrue. L'équipe répète une exécution reproductible qui atteint les deux seuils. Elle peut réutiliser une graine déjà testée, les événements restant générés pendant l'exécution. Le rapport documente les hypothèses relatives aux arrivées, à la gravité, aux durées de consultation et aux admissions.

Un petit cas de recette calculable à la main vérifie qu'un patient admis conserve son lit lorsqu'aucun créneau n'est disponible et que son transfert libère le lit. L'équipe contrôle les heures de transfert, le franchissement des seuils, les trois indicateurs comparatifs et les chiffres annoncés par l'avatar.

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
