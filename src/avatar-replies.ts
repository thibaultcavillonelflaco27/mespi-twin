import type { SessionState } from './simulation-protocol.ts';
import { formatTime } from './simulation-time.ts';

export const intents = ['situation', 'waiting', 'delay', 'boarding', 'beds', 'doctors', 'transfers', 'activity', 'comparison', 'proposal', 'unknown'] as const;
export type Intent = (typeof intents)[number];

export function normalizeMessage(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

export function localIntent(text: string): Intent {
  if (/\b(propos\w*|essay\w*|test\w*|ajout\w*|augment\w*|acceler\w*)\b.*\b(variante|creneaux?|transferts?)\b/.test(text)) return 'proposal';
  if (/\b(compar\w*|bilan|bilans|resultat|resultats|variante)\b/.test(text)) return 'comparison';
  if (/\bboarding\b|\battente (d un|de) transfert\b|adm(?:is|ises) .*attend/.test(text)) return 'boarding';
  if (/\b(delais?|combien de temps|depuis combien de temps|plus longtemps)\b/.test(text)
    && /\b(attent\w*|attend\w*|patient\w*|medecins?|consultations?|pass(?:er|age))\b/.test(text)) return 'delay';
  if (/\b(pourquoi|cause|bloqu\w*|avanc\w*|engorg\w*)\b/.test(text)
    && /\b(file|attent\w*|attend\w*|patients?|consultations?|medecins?|satur\w*|bloqu\w*)\b/.test(text)) return 'situation';
  if (/\b(dernier\w* (mouvements?|evenements?|arrivees?|sorties?)|qu est ce qui a change|quoi de neuf)\b/.test(text)) return 'activity';
  if (/\b(transferts?|transfer\w*)\b/.test(text)) return 'transfers';
  if (/\b(lits?|occupation|satur\w*|de la place|places? libres?|capacite)\b/.test(text)) return 'beds';
  if (/\b(file|attente|attend\w*|patient(?:e|ent|er)|tri|priorit\w*)\b|combien de (patients?|personnes)\b/.test(text)) return 'waiting';
  if (/\bmedecins?\b/.test(text)) return 'doctors';
  if (/\b(bonjour|salut|situation|resume|etat|faire un point|fais (?:moi )?un point|ce qui se passe|ca se passe comment|comment ca va|que se passe t il|que se passe il)\b/.test(text)) return 'situation';
  return 'unknown';
}

export function isFollowUp(text: string) {
  return /^(et (maintenant|alors|apres)|(?:dis m en|tu peux m en dire|peux tu m en dire) plus|tu peux preciser|peux tu preciser)$/.test(text);
}

export function waitingCount(state: SessionState) {
  const { critical, urgent, standard } = state.snapshot.waiting;
  return critical + urgent + standard;
}

export function explainState(intent: Intent, state: SessionState) {
  const { snapshot, baselineHour, capacity, comparison } = state;
  const { beds, waiting, doctorsAvailable } = snapshot;
  const occupied = capacity.beds - beds.available;
  const occupancy = `Lits occupés : ${occupied} sur ${capacity.beds}. En consultation : ${beds.inConsultation}. En attente de transfert : ${beds.boarding}. Lits libres : ${beds.available}.`;
  const waitingText = `File avant consultation : ${waitingCount(state)}. Critiques : ${waiting.critical}, urgents : ${waiting.urgent}, standards : ${waiting.standard}.`;
  const doctorText = `Médecins disponibles : ${doctorsAvailable} sur ${capacity.doctors}.`;

  switch (intent) {
    case 'situation': {
      const observation = beds.available === 0 && doctorsAvailable > 0
        ? 'Tous les lits sont occupés. Une consultation supplémentaire nécessite qu’un lit se libère.'
        : doctorsAvailable === 0
          ? 'Tous les médecins sont en consultation. Un médecin doit se libérer pour qu’une nouvelle consultation puisse commencer.'
          : 'Le service dispose actuellement de lits et de médecins pour prendre en charge les prochaines arrivées.';
      return `${observation} ${occupancy} ${doctorText} ${waitingText}`;
    }
    case 'waiting':
      return `${waitingText} Le moteur traite les patients par gravité, puis par ordre d’arrivée à gravité égale.`;
    case 'delay': {
      const { waiting: queue } = snapshot.positions;
      if (!queue.length) return 'La file avant consultation est vide à cet instant.';
      const earliest = queue.reduce((first, patient) => patient.sinceMinute < first.sinceMinute ? patient : first);
      return `L’attente la plus longue dans la file est de ${snapshot.minute - earliest.sinceMinute} min. Le patient ${earliest.id} y est depuis ${formatTime(earliest.sinceMinute * 60, baselineHour)}. L’heure de passage dépend des prochaines places disponibles et de la priorité.`;
    }
    case 'boarding':
      return `Patients en attente d’un transfert : ${beds.boarding}. Après leur admission, ils gardent leur lit aux urgences jusqu’au transfert. Leur temps d’attente cumulé est de ${snapshot.metrics.boardingMinutes} min à cette heure simulée.`;
    case 'beds':
      return occupancy;
    case 'doctors':
      return `${doctorText} Chaque consultation mobilise aussi un lit. Lits libres : ${beds.available}.`;
    case 'transfers': {
      const transfer = state.activity.find(event => event.type === 'transfer');
      const latest = transfer?.type === 'transfer' ? ` Dans les événements récents, ${transfer.patientId} a été transféré à ${formatTime(transfer.minute * 60, baselineHour)} et a libéré le lit ${transfer.bedId}.` : '';
      return `Transferts effectués : ${snapshot.metrics.transfers}. Patients encore en attente d’un transfert : ${beds.boarding}.${latest}`;
    }
    case 'activity': {
      const latest = state.activity[0];
      if (!latest) return 'Le fil du service est encore vide. Les mouvements apparaissent au démarrage de la simulation.';
      const labels = {
        arrival: 'Arrivée au tri', redirect: 'Réorientation', 'consultation-start': 'Début de consultation',
        admission: 'Admission et mise en attente de transfert', discharge: 'Sortie du service', transfer: 'Transfert en hospitalisation',
      };
      const bed = 'bedId' in latest ? `, lit ${latest.bedId}` : '';
      return `Dernier mouvement à ${formatTime(latest.minute * 60, baselineHour)} : ${labels[latest.type].toLowerCase()} du patient ${latest.patientId}${bed}.`;
    }
    case 'comparison': {
      const { reference, variant, horizonMinute } = comparison;
      const horizon = formatTime(horizonMinute * 60, baselineHour);
      if (!reference || !variant) return `Le comparatif fige les résultats à ${horizon}. ${reference ? 'Le bilan de référence est disponible.' : 'La référence doit encore atteindre cette heure.'} ${comparison.hasVariant ? 'La variante doit aussi atteindre cette heure.' : 'Tu peux me demander de proposer une variante.'}`;
      return `À ${horizon}, le temps cumulé d’attente passe de ${reference.waitingMinutes} à ${variant.waitingMinutes} min, le temps cumulé en boarding de ${reference.boardingMinutes} à ${variant.boardingMinutes} min, et les transferts de ${reference.transfers} à ${variant.transfers}.`;
    }
    default:
      return 'Cette question sort du périmètre des données simulées, ou je ne l’ai pas comprise. Tu peux préciser ce que tu veux regarder, par exemple le délai avant consultation ou le dernier transfert.';
  }
}
