import { patientEventLabels, type SessionState } from './simulation-protocol.ts';
import { formatTime } from './simulation-time.ts';

export const intents = ['situation', 'waiting', 'delay', 'boarding', 'beds', 'available-beds', 'consultations', 'doctors', 'transfers', 'activity', 'comparison', 'proposal', 'triage', 'test-results', 'hospital-capacity', 'unknown'] as const;
export type Intent = (typeof intents)[number];
export type AvatarSubject = Intent | { kind: 'bed'; id: number } | { kind: 'patient'; id: string };

export function normalizeMessage(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

export function localIntent(text: string): AvatarSubject {
  const bed = /\b(?:lit|box|chambre)\s*(?:(?:n|no|numero)\s*)?(\d+)\b/.exec(text);
  if (bed) return { kind: 'bed', id: Number(bed[1]) };
  const patient = /\bp\s*(\d+)\b|\bpatient\s+(?:(?:n|no|numero)\s+)?(\d+)\b/.exec(text);
  if (patient) return { kind: 'patient', id: `P${Number(patient[1] ?? patient[2])}` };
  if (/\b(propos\w*|essay\w*|test\w*|ajout\w*|augment\w*|acceler\w*)\b.*\b(variante|comparatif|renfort|creneaux?|transferts?)\b/.test(text)) return 'proposal';
  if (/\b(hospitalisation|aval)\b/.test(text) && /\b(places?|lits?|plein\w*|complet\w*|capacite|disponibles?)\b/.test(text)) return 'hospital-capacity';
  if (/\b(attent\w*|examens?|analyses?|patients?)\b.*\bresultats?\b|\bresultats?\b.*\b(prets?|disponibles?|attent\w*)\b/.test(text)) return 'test-results';
  if (/\b(tri|infirmi\w*)\b/.test(text)) return 'triage';
  if (/\b(compar\w*|bilan|bilans|resultat|resultats|variante)\b/.test(text)) return 'comparison';
  if (/\bboarding\b|\battente (d un|de) transfert\b|adm(?:is|ises) .*attend/.test(text)) return 'boarding';
  if (/\b(delais?|combien de temps|depuis combien de temps|plus longtemps)\b/.test(text)
    && /\b(attent\w*|attend\w*|patient\w*|medecins?|consultations?|pass(?:er|age))\b/.test(text)) return 'delay';
  if (/\b(pourquoi|cause|bloqu\w*|avanc\w*|engorg\w*)\b/.test(text)
    && /\b(file|attent\w*|attend\w*|patients?|consultations?|medecins?|satur\w*|bloqu\w*)\b/.test(text)) return 'situation';
  if (/\b(dernier\w* (mouvements?|evenements?|arrivees?|sorties?)|qu est ce qui a change|quoi de neuf)\b/.test(text)) return 'activity';
  if (/\b(transferts?|transfer\w*)\b/.test(text)) return 'transfers';
  if (/\b(?:quels?(?: sont les)? lits?|liste des lits?)\b.*\b(?:libres?|disponibles?)\b/.test(text)) return 'available-beds';
  if (/\b(?:combien de (?:patients? |personnes? )?en consultation|consultations? en cours|patients? (?:en consultation|pris en charge))\b/.test(text)) return 'consultations';
  if (/\b(lits?|occupation|satur\w*|de la place|places? libres?|capacite)\b/.test(text)) return 'beds';
  if (/\b(file|attente|attend\w*|patient(?:e|ent|er)|tri|priorit\w*)\b|combien de (patients?|personnes)\b/.test(text)) return 'waiting';
  if (/\bmedecins?\b/.test(text)) return 'doctors';
  if (/\b(bonjour|salut|situation|resume|etat|faire un point|fais (?:moi )?un point|ce qui se passe|ca se passe comment|comment ca va|que se passe t il|que se passe il)\b/.test(text)) return 'situation';
  return 'unknown';
}

export function isFollowUp(text: string) {
  return /^(et (maintenant|alors|apres|depuis quand)|(?:dis m en|tu peux m en dire|peux tu m en dire) plus|tu peux preciser|peux tu preciser)$/.test(text);
}

export function waitingCount(state: SessionState) {
  const { critical, urgent, standard } = state.snapshot.waiting;
  return critical + urgent + standard;
}

function bedLabel(id: number) {
  return `lit ${String(id).padStart(2, '0')}`;
}

export function explainState(intent: AvatarSubject, state: SessionState) {
  const { snapshot, baselineHour, capacity, comparison } = state;
  const { beds, waiting, doctorsAvailable, positions, workflow } = snapshot;
  const clock = (minute: number) => formatTime(minute * 60, baselineHour);
  const occupied = capacity.beds - beds.available;
  const results = workflow ? ` Lits occupés en attendant les résultats ou leur lecture : ${workflow.awaitingResults + workflow.awaitingReview}.` : '';
  const occupancy = `Lits occupés : ${occupied} sur ${capacity.beds}. En consultation : ${beds.inConsultation}.${results} En attente de transfert : ${beds.boarding}. Lits libres : ${beds.available}.`;
  const waitingText = `File avant consultation : ${waitingCount(state)}. Critiques : ${waiting.critical}, urgents : ${waiting.urgent}, standards : ${waiting.standard}.`;
  const doctorText = `Médecins disponibles : ${doctorsAvailable} sur ${capacity.doctors}.`;

  if (typeof intent === 'object') {
    if (intent.kind === 'bed') {
      const bed = positions.beds.find(position => position.id === intent.id);
      if (!bed) return `Le ${bedLabel(intent.id)} ne figure pas sur le plan. Le service compte ${capacity.beds} lits numérotés de 01 à ${String(capacity.beds).padStart(2, '0')}.`;
      if (!bed.occupant) return `Le ${bedLabel(bed.id)} est libre à ${clock(snapshot.minute)}.`;
      const phase = {
        consultation: 'en consultation', boarding: 'en attente de transfert',
        results: 'en attente de résultats', 'review-wait': 'en attente qu’un médecin examine ses résultats',
      }[bed.occupant.phase];
      return `Le patient ${bed.occupant.id} occupe le ${bedLabel(bed.id)}. Il est ${phase} depuis ${clock(bed.occupant.sinceMinute)}.`;
    }
    const bed = positions.beds.find(position => position.occupant?.id === intent.id);
    if (bed) return explainState({ kind: 'bed', id: bed.id }, state);
    const inTriage = workflow?.inTriage.find(patient => patient.id === intent.id);
    if (inTriage) return `Le patient ${intent.id} est en cours de tri depuis ${clock(inTriage.sinceMinute)}.`;
    const awaitingTriage = workflow?.awaitingTriage.find(patient => patient.id === intent.id);
    if (awaitingTriage) return `Le patient ${intent.id} attend le tri depuis ${clock(awaitingTriage.sinceMinute)}.`;
    const queued = positions.waiting.find(patient => patient.id === intent.id);
    if (queued) {
      const reasons = [];
      if (beds.available === 0) reasons.push('tous les lits sont occupés');
      if (doctorsAvailable === 0) reasons.push('tous les médecins sont en consultation');
      const cause = reasons.length ? ` Actuellement, ${reasons.join(' et ')}.` : '';
      return `Le patient ${queued.id} est en salle d’attente depuis ${clock(queued.sinceMinute)}.${cause} Une consultation exige un lit et un médecin disponibles.`;
    }
    const latest = state.activity.find(event => event.patientId === intent.id);
    if (latest?.type === 'transfer') return `Le patient ${intent.id} a été transféré vers l’hospitalisation à ${clock(latest.minute)}.`;
    if (latest?.type === 'discharge') return `Le patient ${intent.id} est sorti du service à ${clock(latest.minute)}.`;
    if (latest?.type === 'redirect') return `Le patient ${intent.id} a été réorienté au tri à ${clock(latest.minute)}.`;
    return `Je n’ai pas de position actuelle pour le patient ${intent.id} dans cette exécution.`;
  }

  switch (intent) {
    case 'triage':
      return workflow ? `Au tri, ${workflow.awaitingTriage.length} patient(s) attendent et ${workflow.inTriage.length} sont pris en charge. ${workflow.nursesAvailable} infirmier(s) disponible(s) sur ${workflow.nursesOnDuty}.`
        : `${waitingText} Le tri est représenté en une seule étape dans ce mode.`;
    case 'test-results':
      return workflow ? `${workflow.awaitingResults} patient(s) attendent des résultats et ${workflow.awaitingReview} attendent qu’un médecin les examine. Ils gardent leur lit pendant cette attente.`
        : 'L’attente des résultats est visible dans la relecture de la journée synthétique.';
    case 'hospital-capacity':
      return workflow ? `Places libres en hospitalisation : ${workflow.hospital.available} sur ${workflow.hospital.capacity}. Un transfert exige une place libre et un créneau.`
        : 'Le nombre de places libres en hospitalisation est visible dans la relecture de la journée synthétique.';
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
    case 'boarding': {
      const current = snapshot.positions.beds.reduce((sum, { occupant }) =>
        occupant?.phase === 'boarding' ? sum + snapshot.minute - occupant.sinceMinute : sum, 0);
      const hospital = workflow && workflow.hospital.available === 0 ? ' Aucune place en hospitalisation n’est libre actuellement.' : '';
      return `Patients en attente d’un transfert : ${beds.boarding}. Ils gardent leur lit aux urgences et cumulent ${current} min d’attente. Depuis le début, transferts déjà effectués compris, le total est de ${snapshot.metrics.boardingMinutes} min.${hospital}`;
    }
    case 'beds':
      return occupancy;
    case 'available-beds': {
      const free = positions.beds.filter(bed => !bed.occupant).map(bed => bedLabel(bed.id));
      return free.length ? `Disponibles à ${clock(snapshot.minute)} : ${free.join(', ')}.` : 'Tous les lits sont occupés à cet instant.';
    }
    case 'consultations':
      return `Consultations en cours : ${beds.inConsultation}. ${doctorText}`;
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
      const bed = 'bedId' in latest ? `, lit ${latest.bedId}` : '';
      return `Dernier mouvement à ${formatTime(latest.minute * 60, baselineHour)} : ${patientEventLabels[latest.type].toLowerCase()} du patient ${latest.patientId}${bed}.`;
    }
    case 'comparison': {
      if (state.replay) return 'Observe les lits, les files et les derniers mouvements sur le plan. Reviens à l’heure de départ de l’essai pour voir ce qu’une autre décision change.';
      if (!comparison) return 'Demande-moi de proposer un comparatif pour tester un transfert supplémentaire et un renfort médical sur la prochaine heure simulée.';
      const { startMinute, endMinute, simulatedFutures } = comparison;
      const { count, withoutSaturation } = simulatedFutures;
      const metric = comparison.focus === 'waitingMinutes' ? 'avant consultation' : 'avant transfert';
      const { variant, reinforcement } = simulatedFutures.effects;
      const waits = `L’attente ${metric} baisse dans ${variant[comparison.focus].improved} cas avec le transfert et ${reinforcement[comparison.focus].improved} avec le renfort, par rapport au fonctionnement habituel.`;
      return `De ${clock(startMinute)} à ${clock(endMinute)}, sur ${count} futurs simulés, ${waits} Le service reste sous 100 % d’occupation à partir de la minute suivante dans ${withoutSaturation.reference} cas en fonctionnement habituel, ${withoutSaturation.variant} avec un transfert supplémentaire et ${withoutSaturation.reinforcement} avec un médecin de renfort.`;
    }
    default:
      return 'Cette question sort du périmètre des données simulées, ou je ne l’ai pas comprise. Tu peux préciser ce que tu veux regarder, par exemple le délai avant consultation ou le dernier transfert.';
  }
}
