import { ArrowDown, GitCompareArrows } from 'lucide-react';
import type { ScenarioResult, SessionCommand, SessionState } from '../simulation-protocol.ts';
import { formatTime } from './format-time.ts';

const numberFormat = new Intl.NumberFormat('fr-FR');

const metrics: { key: keyof ScenarioResult; label: string; unit?: string }[] = [
  { key: 'waitingMinutes', label: 'Attente cumulée avant consultation', unit: 'min' },
  { key: 'boardingMinutes', label: 'Temps cumulé en boarding', unit: 'min' },
  { key: 'transfers', label: 'Transferts effectués' },
];

interface ScenarioControlsProps {
  state: SessionState;
  disabled: boolean;
  send: (command: SessionCommand) => void;
}

export function ScenarioNavigation({ state, disabled, send }: ScenarioControlsProps) {
  return (
    <nav className="scenario-navigation" aria-label="Scénario affiché">
      <div className="scenario-switch">
        <button type="button" aria-pressed={state.scenario === 'reference'} disabled={disabled}
          onClick={() => send({ type: 'view-scenario', scenario: 'reference' })}>Référence</button>
        <button type="button" aria-pressed={state.scenario === 'variant'} disabled={disabled || !state.comparison.hasVariant}
          onClick={() => send({ type: 'view-scenario', scenario: 'variant' })}>Variante</button>
      </div>
      <a href="#comparaison">Voir le comparatif <ArrowDown size={14} aria-hidden="true" /></a>
    </nav>
  );
}

function MetricValue({ value, unit }: { value?: number; unit?: string }) {
  if (value === undefined) return <span className="comparison-pending" aria-label="Bilan à venir">—</span>;
  return <>{numberFormat.format(value)}{unit && <span className="comparison-unit"> {unit}</span>}</>;
}

export function ScenarioComparison({ state, disabled, send }: ScenarioControlsProps) {
  const { comparison, baselineHour } = state;
  const { horizonMinute, transferInterval, hasVariant, reference, variant } = comparison;
  const endTime = formatTime(horizonMinute * 60, baselineHour);
  const completionMessage = variant ? `Les deux bilans sont disponibles à ${endTime}.`
    : hasVariant ? `Le bilan de la variante sera disponible à ${endTime}.`
      : reference ? 'Le bilan de référence est prêt. Tu peux lancer la variante.'
        : `Fais avancer la référence jusqu’à ${endTime} pour pouvoir lancer la variante.`;

  return (
    <section className="panel comparison-panel" id="comparaison" aria-labelledby="comparison-title">
      <div className="comparison-heading">
        <div>
          <div className="panel-heading"><GitCompareArrows size={20} aria-hidden="true" /><h2 id="comparison-title">Comparaison des scénarios</h2></div>
          <p>Bilans figés à {endTime}. Mêmes arrivées, mêmes lits et mêmes médecins.</p>
        </div>
        {!hasVariant && <button className="button primary" type="button" disabled={disabled || !reference}
          onClick={() => send({ type: 'launch-variant' })}>Lancer la variante</button>}
      </div>
      <p className="comparison-status" role="status">{completionMessage}</p>
      <table className="comparison-table" aria-label={`Indicateurs à ${endTime}`}>
        <thead>
          <tr>
            <th scope="col">Indicateur</th>
            <th scope="col">Référence<span>1 créneau toutes les {transferInterval} min</span></th>
            <th scope="col">Variante<span>1 créneau supplémentaire à mi-intervalle</span></th>
          </tr>
        </thead>
        <tbody>
          {metrics.map(({ key, label, unit }) => (
            <tr key={key}>
              <th scope="row">{label}</th>
              <td><MetricValue value={reference?.[key]} unit={unit} /></td>
              <td><MetricValue value={variant?.[key]} unit={unit} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
