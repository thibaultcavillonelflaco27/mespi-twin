import { useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { DayValidation } from '../day-validation.ts';
import { replayDayMinutes } from '../simulation-protocol.ts';
import { formatTime } from '../simulation-time.ts';

const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const signed = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const priorities = { critical: 'Critique', urgent: 'Urgente', standard: 'Standard' } as const;
const priorityOrder = ['critical', 'urgent', 'standard'] as const;

function rounded(value: number) {
  return Math.round(value * 10) / 10;
}

function average(values: number[]) {
  return rounded(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function difference(simulation: number | null, reference: number | null, unit = '') {
  return simulation === null || reference === null ? '—' : `${signed.format(rounded(simulation - reference))}${unit}`;
}

function Summary({ report }: { report: DayValidation }) {
  const { simulation, reference, baselineHour } = report;
  const simulatedOccupancy = average(simulation.occupancyByHour);
  const referenceOccupancy = average(reference.occupancyByHour);
  const totalSaturation = (day: typeof reference) => day.saturation.reduce((total, window) =>
    total + window.endMinute - window.startMinute, 0);
  const simulatedStart = simulation.saturation[0]?.startMinute ?? null;
  const referenceStart = reference.saturation[0]?.startMinute ?? null;
  const time = (minute: number | null) => minute === null ? 'Aucune' : formatTime(minute * 60, baselineHour);
  return (
    <section className="panel validation-summary" aria-labelledby="validation-summary-title">
      <h2 id="validation-summary-title">Écarts sur la journée</h2>
      <p>Les délais médians sont calculés de l’arrivée à la première consultation, parmi les patients qui ont commencé une consultation pendant la journée.</p>
      <table className="validation-table" aria-label="Écarts sur la journée">
        <thead><tr><th scope="col">Indicateur</th><th scope="col">Simulation</th><th scope="col">Référence</th><th scope="col">Écart</th></tr></thead>
        <tbody>
          <tr>
            <th scope="row">Occupation moyenne</th>
            <td>{number.format(simulatedOccupancy)} %</td><td>{number.format(referenceOccupancy)} %</td>
            <td>{difference(simulatedOccupancy, referenceOccupancy, ' pts')}</td>
          </tr>
          {priorityOrder.map(priority => {
            const simulated = simulation.delays[priority];
            const expected = reference.delays[priority];
            return <tr key={priority}>
              <th scope="row">Délai · {priorities[priority]}</th>
              <td>{simulated.medianMinutes === null ? '—' : `${number.format(simulated.medianMinutes)} min`}<small>{simulated.consultations} patients</small></td>
              <td>{expected.medianMinutes === null ? '—' : `${number.format(expected.medianMinutes)} min`}<small>{expected.consultations} patients</small></td>
              <td>{difference(simulated.medianMinutes, expected.medianMinutes, ' min')}</td>
            </tr>;
          })}
          <tr><th scope="row">Transferts</th><td>{simulation.transfers}</td><td>{reference.transfers}</td>
            <td>{difference(simulation.transfers, reference.transfers)}</td></tr>
          <tr><th scope="row">Première saturation</th><td>{time(simulatedStart)}</td><td>{time(referenceStart)}</td>
            <td>{difference(simulatedStart, referenceStart, ' min')}</td></tr>
          <tr><th scope="row">Durée à 100 %</th><td>{totalSaturation(simulation)} min</td><td>{totalSaturation(reference)} min</td>
            <td>{difference(totalSaturation(simulation), totalSaturation(reference), ' min')}</td></tr>
        </tbody>
      </table>
    </section>
  );
}

function DailyProfiles({ report }: { report: DayValidation }) {
  const { simulation, reference, baselineHour } = report;
  const time = (minute: number) => formatTime(minute * 60, baselineHour);
  const series = [
    { key: 'simulation', label: 'Simulation', measures: simulation },
    { key: 'reference', label: 'Référence', measures: reference },
  ];
  return (
    <div className="validation-profiles">
      <section className="panel validation-profile" aria-labelledby="validation-occupancy-title">
        <h2 id="validation-occupancy-title">Occupation heure par heure</h2>
        <div className="validation-chart" aria-hidden="true">
          {simulation.occupancyByHour.map((value, hour) => (
            <div className="validation-hour" key={hour}>
              <i className="validation-simulation" style={{ height: `${value}%` }} />
              <i className="validation-reference" style={{ height: `${reference.occupancyByHour[hour]}%` }} />
            </div>
          ))}
        </div>
        <div className="validation-axis" aria-hidden="true">
          {[0, 4, 8, 12, 16, 20].map(hour => <span key={hour}>{time(hour * 60).split(' ')[0]}</span>)}
        </div>
        <p className="validation-key"><span className="validation-simulation">Simulation</span><span className="validation-reference">Référence</span></p>
        <details>
          <summary>Voir les écarts par heure</summary>
          <table className="validation-table" aria-label="Occupation par heure">
            <thead><tr><th scope="col">Heure</th><th scope="col">Simulation</th><th scope="col">Référence</th><th scope="col">Écart</th></tr></thead>
            <tbody>{simulation.occupancyByHour.map((value, hour) => {
              const expected = rounded(reference.occupancyByHour[hour]);
              return <tr key={hour}><th scope="row">{time(hour * 60)}</th><td>{number.format(value)} %</td>
                <td>{number.format(expected)} %</td><td>{difference(rounded(value), expected, ' pts')}</td></tr>;
            })}</tbody>
          </table>
        </details>
      </section>
      <section className="panel validation-profile" aria-labelledby="validation-saturation-title">
        <h2 id="validation-saturation-title">Périodes de saturation</h2>
        <p>Plages où tous les lits des urgences sont occupés.</p>
        {series.map(item => (
          <div className="validation-saturation" key={item.key}>
            <h3>{item.label}</h3>
            <div className="validation-track" aria-hidden="true">
              {item.measures.saturation.map(window => (
                <i className={`validation-${item.key}`} key={window.startMinute}
                  style={{ left: `${100 * window.startMinute / replayDayMinutes}%`,
                    width: `${100 * (window.endMinute - window.startMinute) / replayDayMinutes}%` }} />
              ))}
            </div>
            <details>
              <summary>{item.measures.saturation.length} période(s) · Voir les horaires</summary>
              <ul>{item.measures.saturation.map(window => (
                <li key={window.startMinute}>{time(window.startMinute)} → {time(window.endMinute)}</li>
              ))}</ul>
            </details>
          </div>
        ))}
      </section>
    </div>
  );
}

export function DayValidationView({ onBack }: { onBack: () => void }) {
  const [report, setReport] = useState<DayValidation>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    const request = new AbortController();
    void fetch('/api/simulation/validation', { signal: request.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Validation indisponible');
        setReport(await response.json() as DayValidation);
      })
      .catch(() => { if (!request.signal.aborted) setError(true); });
    return () => request.abort();
  }, [attempt]);

  return (
    <div className="day-validation">
      <button className="button secondary" type="button" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" /> Retour à l’accueil</button>
      <header className="validation-heading">
        <h1 ref={heading} tabIndex={-1}>Validation sur une journée synthétique</h1>
        <p>La référence fixe décrit une journée type. Les écarts sont calculés en soustrayant la référence à la simulation.</p>
        {report && <p>{formatTime(0, report.baselineHour)} à {formatTime(replayDayMinutes * 60, report.baselineHour)} · {report.parameters.beds} lits · {report.parameters.doctors} médecins à l’ouverture</p>}
      </header>
      {error ? <div className="panel">
        <p role="alert">Le rapport de validation est indisponible.</p>
        <button className="button secondary" type="button" onClick={() => { setError(false); setAttempt(value => value + 1); }}>Réessayer</button>
      </div> : report ? <><Summary report={report} /><DailyProfiles report={report} /></>
        : <p role="status">Calcul de la journée…</p>}
    </div>
  );
}
