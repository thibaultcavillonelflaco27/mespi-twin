import type { SimulationSnapshot } from '../simulation.ts';
import type { SessionState } from '../simulation-protocol.ts';
import { ServiceMap } from './service-map.tsx';

const signed = new Intl.NumberFormat('fr-FR', { signDisplay: 'exceptZero' });

function measured(snapshot: SimulationSnapshot, transfersAtStart: number) {
  const { beds, positions, workflow, metrics } = snapshot;
  return [
    workflow?.awaitingTriage.length ?? 0,
    positions.waiting.length,
    (workflow?.awaitingResults ?? 0) + (workflow?.awaitingReview ?? 0),
    beds.boarding,
    positions.beds.length - beds.available,
    metrics.transfers - transfersAtStart,
  ];
}

const indicators = [
  'En attente de tri',
  'En attente de consultation',
  'En attente de résultats ou de leur lecture',
  'En attente de transfert',
  'Lits occupés aux urgences',
  'Transferts depuis le début de l’essai',
];

export function ReplayComparison({ state, comparison }: {
  state: SessionState; comparison: NonNullable<SessionState['replayComparison']>;
}) {
  const { reference, transfersAtStart } = comparison;
  const trialValues = measured(state.snapshot, transfersAtStart);
  const referenceValues = measured(reference.snapshot, transfersAtStart);
  const changedBeds = new Set<number>();
  for (const [index, bed] of state.snapshot.positions.beds.entries()) {
    const baseline = reference.snapshot.positions.beds[index]?.occupant;
    if (bed.occupant?.id !== baseline?.id || bed.occupant?.phase !== baseline?.phase) changedBeds.add(bed.id);
  }

  return (
    <section className="replay-comparison" aria-labelledby="replay-comparison-title">
      <div className="panel replay-differences">
        <h2 id="replay-comparison-title">Effet de la décision</h2>
        <p>Les deux plans sont à la même heure et reçoivent les mêmes patients. L’écart correspond à l’essai moins la référence.</p>
        <table aria-label="Écarts entre l’essai et la référence">
          <thead>
            <tr><th scope="col">Indicateur</th><th scope="col">Essai</th><th scope="col">Référence</th><th scope="col">Écart</th></tr>
          </thead>
          <tbody>
            {indicators.map((label, index) => {
              const difference = trialValues[index] - referenceValues[index];
              return (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  <td>{trialValues[index]}</td>
                  <td>{referenceValues[index]}</td>
                  <td data-changed={difference !== 0 || undefined}>{signed.format(difference)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <nav className="replay-map-links" aria-label="Accès aux plans">
        <a className="comparison-link" href="#plan-essai">Plan de l’essai</a>
        <a className="comparison-link" href="#plan-reference">Plan sans intervention</a>
      </nav>
      <div className="replay-maps">
        <ServiceMap state={state} id="plan-essai" title="Plan de l’essai" changedBeds={changedBeds} />
        <ServiceMap state={{ ...reference, capacity: { beds: state.capacity.beds }, baselineHour: state.baselineHour }}
          id="plan-reference" title="Plan sans intervention" changedBeds={changedBeds} />
      </div>
    </section>
  );
}
