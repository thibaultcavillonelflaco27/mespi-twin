import { ArrowDown, GitCompareArrows } from 'lucide-react';
import type { ScenarioResult, SessionState } from '../simulation-protocol.ts';
import { formatTime } from '../simulation-time.ts';

const number = new Intl.NumberFormat('fr-FR');
const signedNumber = new Intl.NumberFormat('fr-FR', { signDisplay: 'exceptZero' });

const metrics: { key: keyof ScenarioResult; label: string; unit?: string }[] = [
  { key: 'saturatedMinutes', label: 'Temps avec tous les lits occupés', unit: 'min' },
  { key: 'waitingMinutes', label: 'Attente cumulée avant consultation', unit: 'min' },
  { key: 'boardingMinutes', label: 'Attente cumulée de transfert', unit: 'min' },
  { key: 'transfers', label: 'Transferts effectués' },
];

export function ScenarioNavigation() {
  return (
    <nav className="scenario-navigation" aria-label="Aide à la décision">
      <a className="comparison-link" href="#comparaison">Tester une décision <ArrowDown size={14} aria-hidden="true" /></a>
    </nav>
  );
}

export function ScenarioComparison({ state, onOpenChat }: { state: SessionState; onOpenChat: () => void }) {
  const { comparison, baselineHour, status } = state;
  const canTest = status === 'running' || status === 'paused';
  const time = (minute: number) => formatTime(minute * 60, baselineHour);

  return (
    <section className="panel comparison-panel" id="comparaison" aria-labelledby="comparison-title">
      <div className="comparison-heading">
        <div>
          <div className="panel-heading"><GitCompareArrows size={20} aria-hidden="true" /><h2 id="comparison-title">Tester une décision</h2></div>
          <p>Compare l’heure qui suit avec les mêmes patients et les mêmes arrivées.</p>
        </div>
        {canTest && <button className="button primary" type="button" onClick={onOpenChat}>Parler à la mascotte</button>}
      </div>
      <p className="comparison-status" role="status">
        {comparison ? `Projection de ${time(comparison.startMinute)} à ${time(comparison.endMinute)}. Créneau testé à ${time(comparison.extraTransferMinute)}.`
          : canTest ? 'Dans le chat, écris « Propose une variante », puis « Lance la variante ».'
            : 'Démarre la simulation pour tester l’effet d’un créneau de transfert supplémentaire.'}
      </p>
      {comparison && <table className="comparison-table" aria-label="Effet projeté du créneau supplémentaire">
        <thead>
          <tr>
            <th scope="col">Indicateur</th>
            <th scope="col">Sans créneau ajouté</th>
            <th scope="col">Avec le créneau<span>Écart par rapport à la référence</span></th>
          </tr>
        </thead>
        <tbody>
          {metrics.map(({ key, label, unit }) => {
            const difference = comparison.variant[key] - comparison.reference[key];
            const suffix = unit ? ` ${unit}` : '';
            return (
              <tr key={key}>
                <th scope="row">{label}</th>
                <td>{number.format(comparison.reference[key])}{suffix}</td>
                <td>{number.format(comparison.variant[key])}{suffix}
                  <span className="comparison-difference">{difference === 0 ? 'Aucun écart' : `${signedNumber.format(difference)}${suffix}`}</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>}
    </section>
  );
}
