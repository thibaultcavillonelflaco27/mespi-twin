import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, BedDouble, Bell, CircleAlert, Clock3, Cross, Gauge,
  Pause, Play, RotateCcw, Square, Stethoscope, UsersRound, Volume2, VolumeX,
} from 'lucide-react';
import { speeds, teamRoles, type DashboardState, type OccupancyAlert, type SessionCommand, type SessionState, type Speed } from '../simulation-protocol.ts';
import { AvatarChat } from './avatar-chat.tsx';
import { formatTime } from '../simulation-time.ts';
import { ScenarioComparison, ScenarioNavigation } from './scenario-comparison.tsx';
import { ActivityTimeline, ServiceMap } from './service-map.tsx';
import { useAvatarVoice } from './use-avatar-voice.ts';
import './styles.css';

const statusLabels = {
  ready: 'Prête à démarrer', running: 'En cours', paused: 'En pause', stopped: 'Arrêtée',
};

function useSimulation() {
  const [state, setState] = useState<DashboardState>();
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const stream = new EventSource('/api/simulation/events');
    stream.onmessage = event => {
      setState(JSON.parse(event.data) as DashboardState);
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

function Situation({ state }: { state: SessionState }) {
  const { beds, doctorsAvailable, waiting } = state.snapshot;
  const occupied = state.capacity.beds - beds.available;
  const rate = Math.round(100 * occupied / state.capacity.beds);
  const rows = [
    { Icon: UsersRound, label: 'En salle d’attente', value: waiting.critical + waiting.urgent + waiting.standard },
    { Icon: Stethoscope, label: 'Médecins disponibles', value: `${doctorsAvailable}/${state.capacity.doctors}` },
    { Icon: Clock3, label: 'En attente de transfert', value: beds.boarding },
  ];
  return (
    <section className="panel situation" aria-labelledby="situation-title">
      <h2 id="situation-title">État du service</h2>
      <div className="occupancy"><BedDouble size={18} aria-hidden="true" /><span>Lits occupés</span><strong>{occupied}<small> / {state.capacity.beds}</small></strong></div>
      <div className="occupancy-track" role="meter" aria-label="Occupation des lits" aria-valuenow={rate} aria-valuemin={0} aria-valuemax={100}>
        <span className={rate === 100 ? 'danger-level' : rate >= 75 ? 'warning-level' : ''} style={{ width: `${rate}%` }} />
      </div>
      <dl className="situation-rows">
        {rows.map(({ Icon, label, value }) => <div key={label}><dt><Icon size={16} aria-hidden="true" />{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <dl className="severity-counts" aria-label="Gravité des patients en salle d’attente">
        <div><dt>Critique</dt><dd>{waiting.critical}</dd></div>
        <div><dt>Urgent</dt><dd>{waiting.urgent}</dd></div>
        <div><dt>Standard</dt><dd>{waiting.standard}</dd></div>
      </dl>
      {state.forecast.crossings.length > 0 && (
        <div className="capacity-note">
          <CircleAlert size={16} aria-hidden="true" />
          <div>
            <strong>Projection à {state.forecast.horizonMinutes} min</strong>
            <ul>
              {state.forecast.crossings.map(crossing => (
                <li key={crossing.threshold}>
                  {crossing.threshold} % d’occupation possibles vers {formatTime(crossing.minute * 60, state.baselineHour)}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {beds.available === 0 && doctorsAvailable > 0 && beds.boarding > 0 && (
        <p className="capacity-note"><CircleAlert size={16} aria-hidden="true" /><span>Des médecins sont libres, mais tous les lits sont occupés. Les patients en attente de transfert en occupent {beds.boarding}.</span></p>
      )}
    </section>
  );
}

function TeamPanel({ state, onOpenChat }: { state: DashboardState; onOpenChat: () => void }) {
  const briefing = state.avatar.messages.filter(message => message.run === state.run && message.briefing).at(-1);
  const roles = [
    { role: 'intake', description: 'Suit la file avant consultation et les niveaux de priorité.' },
    { role: 'physician', description: 'Suit les consultations, les médecins disponibles et les patients admis.' },
    { role: 'beds', description: 'Suit les lits libres et les créneaux de transfert vers l’hospitalisation.' },
  ] as const;

  return (
    <section className="panel team-panel" aria-labelledby="team-title">
      <div className="comparison-heading">
        <div>
          <div className="panel-heading"><UsersRound size={20} aria-hidden="true" /><h2 id="team-title">Coordination des urgences</h2></div>
          <p>Tu joues le chef de service. Demande un point à la mascotte et décide quand lancer le test de transfert.</p>
        </div>
        <button className="button secondary" type="button" onClick={onOpenChat}>Ouvrir le fil d’équipe</button>
      </div>
      {briefing && <p className="comparison-status">Observations relayées à <time>{formatTime(briefing.minute * 60, state.baselineHour)}</time></p>}
      <dl className="team-roles">
        {roles.map(({ role, description }) => (
          <div key={role}>
            <dt>{teamRoles[role]}</dt>
            <dd>{briefing?.briefing?.find(item => item.role === role)?.text ?? description}</dd>
          </div>
        ))}
      </dl>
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
  const [chatOpen, setChatOpen] = useState(false);
  const voice = useAvatarVoice(state);
  const voiceLabel = !voice.supported ? 'Voix indisponible' : voice.enabled ? 'Couper le son' : 'Activer la voix';

  function sendSimulationCommand(command: SessionCommand) {
    if (command.type === 'pause' || command.type === 'stop') voice.interrupt?.();
    void send(command);
  }

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand"><div className="brand-icon"><Cross size={21} strokeWidth={2.2} /></div><strong>MESPI <span>Twin</span></strong></div>
          <div className="topbar-actions">
            {voice.voices.length > 1 && <select className="voice-select" aria-label="Voix de la mascotte" value={voice.voiceURI}
              onChange={event => voice.selectVoice(event.target.value)}>
              {voice.voices.map(option => <option key={option.voiceURI} value={option.voiceURI}>{option.name}</option>)}
            </select>}
            <button type="button" className="voice-toggle" aria-pressed={voice.enabled} data-speaking={!!voice.expression} onClick={voice.toggle}
              disabled={!voice.supported || (!state && !voice.enabled)}>
              {voice.enabled ? <Volume2 size={16} aria-hidden="true" /> : <VolumeX size={16} aria-hidden="true" />}
              {voiceLabel}
            </button>
            <span className={`connection ${connected ? 'online' : ''}`} role="status"><i />{connected ? 'Connecté' : 'Connexion au serveur…'}</span>
          </div>
        </div>
      </header>
      <main className="page">
        <div className="page-heading">
          <h1>Service des urgences</h1>
          <span><Activity size={15} /> Données synthétiques</span>
        </div>
        {error && <p className="command-error" role="alert">{error}</p>}
        {voice.error && <p className="command-error" role="status">{voice.error}</p>}
        {state ? (
          <>
            <SimulationControls state={state} disabled={!connected || busy} send={sendSimulationCommand} />
            <ScenarioNavigation />
            <div className="workspace">
              <ServiceMap key={state.run} state={state} />
              <aside className="operational-sidebar" aria-label="Suivi du service">
                <Situation state={state} />
                <ActivityTimeline state={state} />
              </aside>
            </div>
            <TeamPanel state={state} onOpenChat={() => setChatOpen(true)} />
            <ScenarioComparison state={state} onOpenChat={() => setChatOpen(true)} />
            <AlertsPanel alerts={state.alerts} baselineHour={state.baselineHour} />
            <AvatarChat avatar={state.avatar} voiceExpression={voice.expression} baselineHour={state.baselineHour} run={state.run} connected={connected}
              open={chatOpen} onOpenChange={setChatOpen} />
          </>
        ) : <p className="loading" role="status">Chargement du tableau de bord…</p>}
      </main>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<Dashboard />);
