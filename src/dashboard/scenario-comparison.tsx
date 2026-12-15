import { GitCompareArrows } from 'lucide-react';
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

export function ScenarioComparison({ state, onOpenChat }: { state: SessionState; onOpenChat: () => void }) {
  const { comparison, baselineHour, status } = state;
  const canTest = status === 'running' || status === 'paused';
  const time = (minute: number) => formatTime(minute * 60, baselineHour);
  const options = comparison ? [
    { key: 'variant', title: 'Transfert en plus', detail: `Créneau à ${time(comparison.extraTransferMinute)}`, result: comparison.variant },
    { key: 'reinforcement', title: 'Renfort médical', detail: `1 médecin de ${time(comparison.doctorReinforcement.startMinute)} à ${time(comparison.doctorReinforcement.endMinute)}`, result: comparison.reinforcement },
  ] as const : [];

  return (
    <section className="panel comparison-panel" id="comparaison" aria-labelledby="comparison-title">
      <div className="comparison-heading">
        <div>
          <div className="panel-heading"><GitCompareArrows size={20} aria-hidden="true" /><h2 id="comparison-title">Tester une décision</h2></div>
          <p>Compare le fonctionnement habituel, un transfert supplémentaire et un renfort médical sur la prochaine heure simulée.</p>
        </div>
        {canTest && <button className="button secondary" type="button" onClick={onOpenChat}>{comparison ? 'Préparer un nouveau test' : 'Préparer le test'}</button>}
      </div>
      <p className="comparison-status" role="status">
        {comparison ? `Projection de ${time(comparison.startMinute)} à ${time(comparison.endMinute)}. ${comparison.simulatedFutures.count} futurs simulés depuis le même état, avec les mêmes arrivées pour les trois options dans chaque futur.`
          : canTest ? 'La mascotte te guide jusqu’au comparatif dans le fil de discussion.' : 'Aucun test pour cette simulation.'}
      </p>
      {comparison && <div className="comparison-scroll" role="region" aria-label="Résultats du comparatif" tabIndex={0}>
      <table className="comparison-table" aria-label="Effets projetés des décisions">
        <thead>
          <tr>
            <th scope="col">Indicateur</th>
            <th scope="col">Fonctionnement habituel</th>
            {options.map(option => <th key={option.key} scope="col">{option.title}<span>{option.detail}</span></th>)}
          </tr>
        </thead>
        <tbody className="future-results">
          <tr>
            <th scope="row">Futurs sans saturation<span>Occupation inférieure à 100 % à chaque minute projetée</span></th>
            {(['reference', ...options.map(option => option.key)] as const).map(key => {
              const { count, withoutSaturation } = comparison.simulatedFutures;
              const share = Math.round(withoutSaturation[key] * 100 / count);
              return <td key={key}>
                <strong>{share} %</strong><span>{withoutSaturation[key]} sur {count}</span>
                <div className="future-bar" aria-hidden="true"><div style={{ width: `${share}%` }} /></div>
              </td>;
            })}
          </tr>
        </tbody>
        <tbody>
          <tr className="comparison-detail-heading"><th scope="rowgroup" colSpan={4}>Indicateurs pour la trajectoire de démonstration</th></tr>
          {metrics.map(({ key, label, unit }) => {
            const suffix = unit ? ` ${unit}` : '';
            return (
              <tr key={key}>
                <th scope="row">{label}</th>
                <td>{number.format(comparison.reference[key])}{suffix}</td>
                {options.map(option => {
                  const difference = option.result[key] - comparison.reference[key];
                  return <td key={option.key}>{number.format(option.result[key])}{suffix}
                    <span className="comparison-difference">{difference === 0 ? 'Aucun écart' : `${signedNumber.format(difference)}${suffix}`}</span>
                  </td>;
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>}
    </section>
  );
}
