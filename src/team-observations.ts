import type { SessionState, TeamObservation } from './simulation-protocol.ts';
import { formatTime } from './simulation-time.ts';

export function teamObservations(state: SessionState): TeamObservation[] {
  const { beds, doctorsAvailable, waiting, workflow } = state.snapshot;
  const totalWaiting = waiting.critical + waiting.urgent + waiting.standard;
  const nextTransfer = formatTime(state.nextTransferMinute * 60, state.baselineHour);
  const consultation = beds.inConsultation === 1 ? 'Une consultation est en cours.'
    : `${beds.inConsultation} consultations sont en cours.`;
  const boarding = beds.boarding === 1 ? 'Un patient admis garde son lit en attendant son transfert.'
    : `${beds.boarding} patients admis gardent leur lit en attendant leur transfert.`;
  const triage = workflow ? `Au tri, ${workflow.inTriage.length} en cours, ${workflow.awaitingTriage.length} en attente. ` : '';
  const results = workflow ? ` ${workflow.awaitingResults} attendent des résultats et ${workflow.awaitingReview} attendent leur lecture.` : '';
  const hospital = workflow ? ` Places libres en hospitalisation : ${workflow.hospital.available} sur ${workflow.hospital.capacity}.` : '';

  return [
    {
      role: 'intake',
      text: triage + (totalWaiting === 0 ? 'La file avant consultation est vide.'
        : `File avant consultation de ${totalWaiting} patient${totalWaiting > 1 ? 's' : ''}, dont ${waiting.critical} en priorité critique et ${waiting.urgent} en priorité urgente.`),
    },
    {
      role: 'physician',
      text: `${consultation} ${doctorsAvailable} sur ${state.capacity.doctors} médecins sont disponibles. ${boarding}${results}`,
    },
    {
      role: 'beds',
      text: `Lits libres aux urgences, ${beds.available}. Le prochain créneau prévu vers l’hospitalisation est à ${nextTransfer}.${hospital}`,
    },
  ];
}
