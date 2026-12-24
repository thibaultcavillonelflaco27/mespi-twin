import { useEffect, useRef, useState } from 'react';
import { ArrowRightLeft, GitCompareArrows, Play, Stethoscope } from 'lucide-react';
import { decisionLabels as actions } from '../simulation-protocol.ts';
import type { ComparisonState, Decision, ScenarioResult, SessionCommand, SessionState, WaitEffect, WaitMetric } from '../simulation-protocol.ts';
import { formatTime } from '../simulation-time.ts';

const number = new Intl.NumberFormat('fr-FR');
const signedNumber = new Intl.NumberFormat('fr-FR', { signDisplay: 'exceptZero' });

const metrics: { key: keyof ScenarioResult; label: string; unit?: string }[] = [
  { key: 'saturatedMinutes', label: 'Temps avec tous les lits occupés', unit: 'min' },
  { key: 'waitingMinutes', label: 'Attente cumulée avant consultation', unit: 'min' },
  { key: 'boardingMinutes', label: 'Attente cumulée de transfert', unit: 'min' },
  { key: 'transfers', label: 'Transferts effectués' },
];

const measures = {
  waitingMinutes: 'avant consultation',
  boardingMinutes: 'avant transfert',
};

function effectLabel(effect: WaitEffect) {
  const { medianGain } = effect;
  if (medianGain === 0) return 'Écart médian nul';
  return `${number.format(Math.abs(medianGain))} min de ${medianGain > 0 ? 'moins' : 'plus'} en médiane`;
}

function MetricValue({ value, reference, unit }: { value: number; reference?: number; unit?: string }) {
  const suffix = unit ? ` ${unit}` : '';
  const difference = reference === undefined ? undefined : value - reference;
  return <>
    {number.format(value)}{suffix}
    {difference !== undefined && <span className="comparison-difference">
      {difference === 0 ? 'Aucun écart' : `${signedNumber.format(difference)}${suffix}`}
    </span>}
  </>;
}

function SaturationResult({ withoutSaturation, count }: { withoutSaturation: number; count: number }) {
  const share = Math.round(withoutSaturation * 100 / count);
  return <>
    <strong>{share} %</strong><span>{withoutSaturation} sur {count}</span>
    <div className="future-bar" aria-hidden="true"><div style={{ width: `${share}%` }} /></div>
  </>;
}

function Outcome({ comparison }: { comparison: ComparisonState }) {
  const { decision, simulatedFutures, focus } = comparison;
  const { count, effects } = simulatedFutures;
  const order: WaitMetric[] = focus === 'waitingMinutes'
    ? ['waitingMinutes', 'boardingMinutes'] : ['boardingMinutes', 'waitingMinutes'];
  const medical = effects.reinforcement[focus];
  const transfer = effects.variant[focus];
  const lead = medical.improved > transfer.improved ? 'Le renfort médical' : 'Le transfert supplémentaire';
  const improved = Math.max(medical.improved, transfer.improved);
  let title = `${lead} réduit l’attente ${measures[focus]} dans ${improved} cas sur ${count}.`;
  if (medical.improved === transfer.improved) {
    title = improved === 0
      ? `Aucune option ne réduit l’attente ${measures[focus]} dans ces ${count} cas.`
      : `Chaque action réduit l’attente ${measures[focus]} dans ${improved} cas sur ${count}.`;
  }
  return (
    <div className="outcome">
      <div role="status">
        {decision && <p className="picked">Ton choix · {actions[decision]}</p>}
        <h3>{title}</h3>
      </div>
      <p className="decision-context">{comparison.context}</p>
      <p>Écarts par rapport à l’organisation actuelle, avec les mêmes arrivées dans chaque scénario.</p>
      <div className="wait-effects">
        {(['reinforcement', 'variant'] as const).map(key => (
          <section key={key} aria-label={actions[key]}>
            <h4>{actions[key]}</h4>
            {order.map(metric => {
              const effect = effects[key][metric];
              const equal = count - effect.improved - effect.worsened;
              return <div key={metric} className="wait-metric">
                <div><strong>Attente {measures[metric]}</strong><span>{effectLabel(effect)}</span></div>
                <div className="effect-bar" aria-hidden="true">
                  <i style={{ width: `${100 * effect.improved / count}%` }} />
                  <i style={{ width: `${100 * effect.worsened / count}%` }} />
                </div>
                <p><b>{effect.improved} baisse{effect.improved > 1 && 's'}</b> · {equal} sans effet · <em>{effect.worsened} hausse{effect.worsened > 1 && 's'}</em></p>
              </div>;
            })}
          </section>
        ))}
      </div>
      <p>Les minutes s’additionnent pour tous les patients. Deux personnes qui attendent 10 min cumulent 20 min.
        La médiane donne l’écart au milieu des {count} résultats classés.</p>
    </div>
  );
}

function DecisionPanel({ state, disabled, send }: ComparisonProps) {
  const { snapshot, run, capacity, baselineHour, comparison, replay } = state;
  const { beds, doctorsAvailable, positions, minute } = snapshot;
  const [delay, setDelay] = useState(comparison?.startMinute === minute ? comparison.extraTransferMinute - minute : 1);
  const pending = useRef<Decision | null>(null);
  useEffect(() => {
    if (!pending.current || comparison?.decision !== pending.current || comparison.startMinute !== minute
      || comparison.extraTransferMinute !== minute + delay) return;
    pending.current = null;
    const result = document.getElementById('decision-results');
    result?.focus({ preventScroll: true });
    result?.scrollIntoView({ block: 'start' });
  }, [comparison, minute, delay]);
  const time = (offset: number) => formatTime((minute + offset) * 60, baselineHour);
  function choose(decision: Decision) {
    if (replay) {
      send({ type: 'play-decision', minute, run, decision, delay });
      return;
    }
    pending.current = decision;
    send({ type: 'compare', minute, run, decision, delay });
  }
  const choices = [
    { key: 'reference', icon: Play, detail: 'Ressources identiques' },
    { key: 'reinforcement', icon: Stethoscope, detail: `Pendant 30 min dès ${time(1)}` },
    { key: 'variant', icon: ArrowRightLeft, detail: `Un créneau en plus à ${time(delay)}` },
  ] as const;
  const sameTest = comparison?.startMinute === minute && comparison.extraTransferMinute === minute + delay;
  return (
    <div className="decision-panel" role="group" aria-labelledby="comparison-title">
      <div className="comparison-heading">
        <h2 id="comparison-title">{replay ? 'Quelle décision veux-tu essayer sur le plan ?' : 'Que proposes-tu pour l’heure à venir ?'}</h2>
        <label>Délai du transfert
          <select value={delay} onChange={event => setDelay(Number(event.target.value))} disabled={disabled}>
            {[1, 15, 30, 45].filter(value => !replay || minute + value <= replay.endMinute)
              .map(value => <option key={value} value={value}>{value} min</option>)}
          </select>
        </label>
      </div>
      <dl className="decision-stats">
        <div><dt>Avant consultation</dt><dd>{positions.waiting.length}</dd></div>
        <div><dt>Lits libres</dt><dd>{beds.available}/{capacity.beds}</dd></div>
        <div><dt>Médecins libres</dt><dd>{doctorsAvailable}/{capacity.doctors}</dd></div>
        <div><dt>Avant transfert</dt><dd>{beds.boarding}</dd></div>
      </dl>
      <div className="decision-choices">
        {choices.map(({ key, icon: Icon, detail }) => (
          <button type="button" key={key} onClick={() => choose(key)} disabled={disabled}
            aria-pressed={sameTest && comparison?.decision === key}>
            <Icon size={20} aria-hidden="true" />
            <span><strong>{replay && key === 'variant' ? 'Demander un transfert' : actions[key]}</strong><small>{detail}</small></span>
          </button>
        ))}
      </div>
      {replay ? <p className="decision-note">Chaque essai repart de {time(0)} avec les mêmes arrivées. Un transfert exige une place libre en hospitalisation.</p>
        : comparison && !sameTest
        ? <p className="decision-note changed">Le résultat précédent reste affiché. Choisis une action pour tester le créneau de {time(delay)}.</p>
        : <p className="decision-note">Choisis une action pour comparer les trois options sur 50 scénarios. La simulation reste en pause.</p>}
    </div>
  );
}

interface ComparisonProps {
  state: SessionState;
  disabled: boolean;
  send: (command: SessionCommand) => void;
}

export function ScenarioComparison(props: ComparisonProps) {
  const { comparison, baselineHour, status, snapshot, replay } = props.state;
  const paused = status === 'paused';
  if (replay && (replay.branch || snapshot.minute >= replay.endMinute)) return null;
  if (!paused && !comparison) return null;
  const time = (minute: number) => formatTime(minute * 60, baselineHour);
  const options = comparison ? [
    { key: 'reference', title: 'Fonctionnement habituel', detail: '', result: comparison.reference },
    { key: 'variant', title: 'Transfert en plus', detail: `Créneau à ${time(comparison.extraTransferMinute)}`, result: comparison.variant },
    { key: 'reinforcement', title: 'Renfort médical', detail: `1 médecin de ${time(comparison.doctorReinforcement.startMinute)} à ${time(comparison.doctorReinforcement.endMinute)}`, result: comparison.reinforcement },
  ] as const : [];

  return (
    <section className="panel comparison-panel" id="comparaison" aria-label="Décisions et résultats">
      {paused && <DecisionPanel key={snapshot.minute} {...props} />}
      {comparison && <>
        <div className="result-heading" id="decision-results" tabIndex={-1}>
          <GitCompareArrows size={19} aria-hidden="true" />
          <h2>Résultats de {time(comparison.startMinute)} à {time(comparison.endMinute)}</h2>
          <span>Créneau testé à {time(comparison.extraTransferMinute)}</span>
          {paused && <a className="comparison-link" href="#comparaison">Revoir les choix ↑</a>}
        </div>
        <Outcome comparison={comparison} />
        <section className="comparison-cards" aria-label="Indicateurs par option">
          <p>Un futur sans saturation reste sous 100 % d’occupation à chaque minute projetée.</p>
          {options.map(option => (
            <section className="comparison-card" key={option.key} aria-label={option.title}>
              <header><h3>{option.title}</h3>{option.detail && <p>{option.detail}</p>}</header>
              <dl className="comparison-card-future future-results">
                <dt>Futurs sans saturation</dt>
                <dd><SaturationResult withoutSaturation={comparison.simulatedFutures.withoutSaturation[option.key]}
                  count={comparison.simulatedFutures.count} /></dd>
              </dl>
              <p className="comparison-card-caption">Trajectoire de démonstration</p>
              <dl className="comparison-card-metrics">
                {metrics.map(({ key, label, unit }) => (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd><MetricValue value={option.result[key]} unit={unit}
                      reference={option.key === 'reference' ? undefined : comparison.reference[key]} /></dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </section>
        <div className="comparison-scroll" role="region" aria-label="Résultats du comparatif" tabIndex={0}>
          <table className="comparison-table" aria-label="Effets projetés des décisions">
            <thead>
              <tr>
                <th scope="col">Indicateur</th>
                {options.map(option => <th key={option.key} scope="col">{option.title}{option.detail && <span>{option.detail}</span>}</th>)}
              </tr>
            </thead>
            <tbody className="future-results">
              <tr>
                <th scope="row">Futurs sans saturation<span>Occupation inférieure à 100 % à chaque minute projetée</span></th>
                {options.map(({ key }) => <td key={key}>
                  <SaturationResult withoutSaturation={comparison.simulatedFutures.withoutSaturation[key]}
                    count={comparison.simulatedFutures.count} />
                </td>)}
              </tr>
            </tbody>
            <tbody>
              <tr className="comparison-detail-heading"><th scope="rowgroup" colSpan={4}>Indicateurs pour la trajectoire de démonstration</th></tr>
              {metrics.map(({ key, label, unit }) => (
                <tr key={key}>
                  <th scope="row">{label}</th>
                  {options.map(option => <td key={option.key}>
                    <MetricValue value={option.result[key]} unit={unit}
                      reference={option.key === 'reference' ? undefined : comparison.reference[key]} />
                  </td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>}
    </section>
  );
}
