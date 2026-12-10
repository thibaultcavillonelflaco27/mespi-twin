# Architecture technique

MESPI Twin est conçu comme une application web locale en TypeScript. Un serveur Node.js pilote la simulation et un tableau de bord React affiche l’état du service. Le [contexte du projet](../contexte.md) définit les règles de prise en charge et le comportement attendu de la démonstration.

```mermaid
flowchart LR
    UI["Tableau de bord React"] -->|"Commandes et messages HTTP"| S["Serveur Node.js"]
    S -->|"États, alertes et messages SSE"| UI
    S --> M["Moteur de simulation"]
    M -->|"Événements et indicateurs"| S
    S --> A["Avatar conversationnel"]
    A --> L["Mistral API ou Ollama"]
    UI --> V["Synthèse vocale du navigateur"]
    S --> T["Synthèse vocale macOS"]
```

## Responsabilités des modules

| Module | Données et responsabilités |
| --- | --- |
| **Moteur de simulation** | Gère les arrivées, les files, les ressources, les consultations, le *boarding* et les transferts. Reçoit un état initial, une graine et un calendrier de transfert. Avance jusqu’à une heure simulée donnée et produit les événements, les compteurs et les alertes. |
| **Serveur de session** | Lie le temps réel à l’horloge simulée et traite les commandes de démarrage, pause, reprise, arrêt et vitesse. Conserve en mémoire les exécutions et le fil de la session de démonstration. Fournit l’état courant pour resynchroniser le navigateur après une reconnexion. |
| **Tableau de bord** | Affiche l’horloge, les files par gravité, les lits disponibles ou occupés, les médecins disponibles, les alertes, le fil et le comparatif. Envoie les commandes en HTTP et reçoit les mises à jour par Server-Sent Events (SSE). |
| **Avatar conversationnel** | Consulte l’état horodaté, les changements récents et le fil. Répond aux questions, peut intervenir spontanément et propose des variantes de transfert. Le serveur valide les propositions structurées du modèle. |
| **Synthèse vocale** | Lit le texte affiché dans le fil. Traite les messages séparément de la simulation et respecte le réglage de coupure du son. |

## Horloge et comparaison

L’horloge affichée avance entre les événements. Le moteur traite chaque changement à son heure simulée, selon un ordre déterministe pour les événements simultanés. La pause fige l’état du service et laisse la conversation accessible. Le tableau de bord et l’avatar travaillent à partir des mêmes données horodatées.

Les tirages d’arrivées et de caractéristiques des patients sont indépendants du calendrier des transferts. La graine et le rang du patient permettent de reproduire ces tirages dans la variante. Quand l’utilisateur écrit « Lance la variante », le serveur lance une seule fois la proposition active et applique les paramètres affichés dans le fil. Les compteurs de référence et de variante sont figés au même horizon simulé. Les temps cumulés comptent aussi l’attente déjà écoulée des patients encore présents à cet instant.

Le comparatif conserve deux exécutions en mémoire, chacune avec son horloge, son historique et un bilan indépendant. Le moteur copie les compteurs au point de mesure avant de poursuivre jusqu’à l’heure demandée. La confirmation écrite s’applique à la proposition de la référence active et ne démarre qu’une seule variante.

Le tableau de bord de la semaine 2 utilise une session en mémoire partagée entre les onglets du navigateur. Les commandes HTTP modifient cette session et le flux SSE diffuse l’état complet, avec les alertes récentes. Un rechargement du navigateur retrouve la session tant que le serveur tourne. Le [README](../README.md#tester-dans-le-navigateur) décrit le parcours de vérification et les heures attendues pour la démo locale.

## Alertes et dépendances externes

Le moteur détecte les franchissements de 75 % et de 100 % et transmet les valeurs au tableau de bord. Chaque seuil se réactive lorsque l’occupation repasse en dessous. Si les deux seuils sont franchis au même instant, seule l’occupation complète est annoncée. Une annonce tardive garde l’heure de l’événement qui l’a déclenchée.

Le texte des alertes de seuil peut être produit directement à partir de l’événement du moteur. L’avatar peut ensuite l’expliquer et commenter d’autres évolutions. Le texte d’une réponse apparaît dès qu’il est disponible. La lecture audio suit séparément. La simulation, le tableau de bord et le calcul des comparaisons restent disponibles si le modèle conversationnel ou la voix tarde à répondre.

Le chat écrit est rattaché à la session et transporte ses mises à jour sur le même flux SSE. Les réponses sont composées à partir de l’état capturé à l’envoi de la question. Le classement local couvre les questions courantes. Si une clé Mistral est configurée, un appel borné peut reconnaître le sujet d’une question inconnue du classement local. Le serveur compose ensuite la réponse avec les données du moteur et contrôle la confirmation de la variante.

Le navigateur reçoit les messages horodatés du fil et lit les nouvelles interventions de la mascotte. Quand le serveur tourne sur macOS avec une voix française compatible, il génère l’audio des messages à la demande. Les voix françaises du navigateur sont aussi proposées via Web Speech. La lecture est active par défaut et attend le premier geste requis par le navigateur. Les alertes répétées sont espacées en temps réel côté serveur, indépendamment de la vitesse de simulation. Le tableau de bord conserve leurs événements. Le navigateur exclut de la file les annonces qui ont été remplacées ou qui ont vieilli en attendant la lecture. Le contrôle audio arrête la lecture et vide les annonces en attente. L’expression de la mascotte suit le début et la fin de la lecture après le premier message de l’utilisateur.
