import { useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, BedDouble, Bell, CircleAlert, Clock3, Cross, Gauge, ListFilter,
  Pause, Play, RotateCcw, Square, Stethoscope, UsersRound,
} from 'lucide-react';
import { speeds, type OccupancyAlert, type SessionCommand, type SessionState, type Speed } from '../simulation-protocol.ts';
import './styles.css';

const statusLabels = {
  ready: 'Prête à démarrer', running: 'En cours', paused: 'En pause', stopped: 'Arrêtée',
};

function formatTime(seconds: number, baselineHour: number, withSeconds = false) {
  const total = baselineHour * 3_600 + seconds;
  const day = Math.floor(total / 86_400);
  const hours = String(Math.floor(total / 3_600) % 24).padStart(2, '0');
  const minutes = String(Math.floor(total / 60) % 60).padStart(2, '0');
  const remainder = String(total % 60).padStart(2, '0');
  return `${hours}:${minutes}${withSeconds ? `:${remainder}` : ''}${day ? ` J+${day}` : ''}`;
}

function useSimulation() {
  const [state, setState] = useState<SessionState>();
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const stream = new EventSource('/api/simulation/events');
    stream.onmessage = event => {
      setState(JSON.parse(event.data) as SessionState);
      setConnected(true);
    };
    stream.onerror = () => setConnected(false);
    return () => stream.close();
  }, []);

  async function send(command: SessionCommand) {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/simulation/commands', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(command),
      });
      if (!response.ok) {
        const body = await response.json() as { error?: string };
        setError(body.error ?? 'La commande a échoué.');
      }
    } catch {
      setError('Connexion au serveur interrompue.');
    } finally {
      setBusy(false);
    }
  }

  return { state, connected, busy, error, send };
}

function SimulationControls({ state, disabled, send }: {
  state: SessionState;
  disabled: boolean;
  send: (command: SessionCommand) => void;
}) {
  const { status, speed, elapsedSeconds } = state;
  const actions = {
    ready: { label: 'Démarrer', action: 'start', Icon: Play },
    running: { label: 'Mettre en pause', action: 'pause', Icon: Pause },
    paused: { label: 'Reprendre', action: 'resume', Icon: Play },
    stopped: { label: 'Redémarrer', action: 'start', Icon: RotateCcw },
  } as const;
  const { label, action, Icon } = actions[status];

  return (
    <section className="control-panel" aria-label="Commandes de simulation">
      <div className="clock-block">
        <div className="clock-label"><Clock3 size={15} /> Heure simulée</div>
        <time className="clock-value" aria-label="Heure simulée">{formatTime(elapsedSeconds, state.baselineHour, true)}</time>
        <span className={`simulation-status status-${status}`}><span />{statusLabels[status]}</span>
      </div>
      <div className="controls">
        <div className="control-actions">
          <button className="button primary" type="button" disabled={disabled} onClick={() => send({ type: action })}>
            <Icon size={16} />{label}
          </button>
          <button className="button secondary" type="button" disabled={disabled || status === 'ready' || status === 'stopped'}
            onClick={() => send({ type: 'stop' })}>
            <Square size={14} />Arrêter
          </button>
        </div>
        <label className="speed-control">
          <Gauge size={17} />
          <span>Vitesse</span>
          <select value={speed} disabled={disabled} onChange={event => send({ type: 'speed', speed: Number(event.target.value) as Speed })}>
            {speeds.map(option => <option key={option} value={option}>×{option}</option>)}
          </select>
        </label>
      </div>
    </section>
  );
}

function Metric({ label, value, unit, detail, icon, tone }: {
  label: string;
  value: number;
  unit?: string;
  detail: string;
  icon: ReactNode;
  tone: 'teal' | 'blue' | 'violet' | 'amber';
}) {
  return (
    <article className="metric">
      <div className={`metric-icon tone-${tone}`} aria-hidden="true">{icon}</div>
      <h2>{label}</h2>
      <div className="metric-value">{value}{unit && <span>{unit}</span>}</div>
      <p>{detail}</p>
    </article>
  );
}

function BedPanel({ beds }: { beds: SessionState['snapshot']['beds'] }) {
  const groups = [
    { count: beds.inConsultation, label: 'En consultation', status: 'consultation' },
    { count: beds.boarding, label: 'En attente de transfert', status: 'boarding' },
    { count: beds.available, label: 'Disponibles', status: 'available' },
  ];
  return (
    <section className="panel" aria-labelledby="beds-title">
      <div className="panel-heading"><BedDouble size={19} /><h2 id="beds-title">Occupation des lits</h2></div>
      <div className="beds-grid" aria-hidden="true">
        {groups.flatMap(({ count, status }) => Array.from({ length: count }, (_, index) => (
          <span key={`${status}-${index}`} className={`bed bed-${status}`}><BedDouble size={21} /></span>
        )))}
      </div>
      <ul className="legend">
        {groups.map(({ count, label, status }) => (
          <li key={status}><span className={`legend-dot bed-${status}`} /><span>{label}</span><strong>{count}</strong></li>
        ))}
      </ul>
    </section>
  );
}

function QueuePanel({ waiting, total }: { waiting: SessionState['snapshot']['waiting']; total: number }) {
  const rows = [
    { label: 'Critique', count: waiting.critical, tone: 'critical' },
    { label: 'Urgent', count: waiting.urgent, tone: 'urgent' },
    { label: 'Standard', count: waiting.standard, tone: 'standard' },
  ];
  return (
    <section className="panel" aria-labelledby="queue-title">
      <div className="panel-heading"><ListFilter size={19} /><h2 id="queue-title">File avant consultation</h2></div>
      <ul className="queue">
        {rows.map(({ label, count, tone }) => (
          <li key={label} className={`queue-${tone}`}>
            <div className="queue-label"><span><i />{label}</span><strong>{count}</strong></div>
            <div className="queue-track" aria-hidden="true"><div style={{ width: `${total ? 100 * count / total : 0}%` }} /></div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AlertsPanel({ alerts, baselineHour }: { alerts: OccupancyAlert[]; baselineHour: number }) {
  return (
    <section className="panel alerts-panel" aria-labelledby="alert-title">
      <div className="alerts-heading">
        <div className="panel-heading"><Bell size={19} /><h2 id="alert-title">Alertes d’occupation</h2></div>
        <div className="thresholds" aria-label="Seuils d’occupation">
          <span className="threshold warning"><i />75 %</span><span className="threshold danger"><i />100 %</span>
        </div>
      </div>
      <div aria-live="polite" className="sr-only">
        {alerts[0] && `${formatTime(alerts[0].minute * 60, baselineHour)}. Seuil de ${alerts[0].threshold} %. ${alerts[0].occupied} lits occupés sur ${alerts[0].capacity}.`}
      </div>
      {alerts.length === 0 ? (
        <p className="empty-alerts">Aucun seuil atteint pour cette simulation.</p>
      ) : (
        <ul className="alerts-list">
          {alerts.map(alert => (
            <li key={`${alert.minute}-${alert.threshold}`}>
              <span className={`alert-icon ${alert.threshold === 100 ? 'danger' : 'warning'}`}><CircleAlert size={18} /></span>
              <div className="alert-text">
                <strong>{alert.threshold === 100 ? 'Saturation des lits' : 'Seuil de 75 % atteint'}</strong>
                <span>{alert.occupied} lits occupés sur {alert.capacity}</span>
              </div>
              <time>{formatTime(alert.minute * 60, baselineHour)}</time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Dashboard() {
  const { state, connected, busy, error, send } = useSimulation();
  const snapshot = state?.snapshot;
  const waiting = snapshot ? Object.values(snapshot.waiting).reduce((sum, count) => sum + count, 0) : 0;
  const occupied = snapshot ? snapshot.beds.inConsultation + snapshot.beds.boarding : 0;

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand"><div className="brand-icon"><Cross size={21} strokeWidth={2.2} /></div><strong>MESPI <span>Twin</span></strong></div>
          <span className={`connection ${connected ? 'online' : ''}`} role="status"><i />{connected ? 'Connecté' : 'Connexion au serveur…'}</span>
        </div>
      </header>
      <main className="page">
        <div className="page-heading">
          <h1>Service des urgences</h1>
          <span><Activity size={15} /> Données synthétiques</span>
        </div>
        {error && <p className="command-error" role="alert">{error}</p>}
        {state && snapshot ? (
          <>
            <SimulationControls state={state} disabled={!connected || busy} send={send} />
            <section className="metrics" aria-label="Indicateurs du service">
              <Metric label="Occupation des lits" value={Math.round(100 * occupied / state.capacity.beds)} unit="%"
                detail={`${occupied} sur ${state.capacity.beds} lits occupés`} icon={<BedDouble size={20} />} tone="teal" />
              <Metric label="Patients en attente" value={waiting} detail="Avant consultation"
                icon={<UsersRound size={20} />} tone="blue" />
              <Metric label="Médecins disponibles" value={snapshot.doctorsAvailable} detail={`Sur ${state.capacity.doctors} médecins`}
                icon={<Stethoscope size={20} />} tone="violet" />
              <Metric label="Patients en boarding" value={snapshot.beds.boarding} detail="En attente de transfert"
                icon={<Clock3 size={20} />} tone="amber" />
            </section>
            <div className="detail-grid">
              <BedPanel beds={snapshot.beds} />
              <QueuePanel waiting={snapshot.waiting} total={waiting} />
            </div>
            <AlertsPanel alerts={state.alerts} baselineHour={state.baselineHour} />
          </>
        ) : <p className="loading" role="status">Chargement du tableau de bord…</p>}
      </main>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<Dashboard />);
