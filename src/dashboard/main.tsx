import { useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, ArrowRight, BedDouble, Bell, CircleAlert, Clock3, Cross, Gauge, GitCompareArrows, ListChecks,
  Pause, Play, RotateCcw, Square, Stethoscope, UsersRound, Volume2, VolumeX,
} from 'lucide-react';
import { decisionLabels, demoServiceParameters, exercises, serviceParameterMaximums, speeds, teamRoles, type DashboardState, type OccupancyAlert, type SessionCommand, type SessionState, type Speed } from '../simulation-protocol.ts';
import { AvatarChat } from './avatar-chat.tsx';
import { formatTime } from '../simulation-time.ts';
import { ScenarioComparison } from './scenario-comparison.tsx';
import { ReplayComparison } from './replay-comparison.tsx';
import { DayValidationView } from './day-validation.tsx';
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

const serviceFields = [
  { name: 'beds', label: 'Lits ouverts', Icon: BedDouble, detail: 'Lits utilisables en même temps' },
  { name: 'doctors', label: 'Médecins en poste', Icon: Stethoscope, detail: 'Médecins présents pendant la simulation' },
  { name: 'transferInterval', label: 'Cadence des transferts', Icon: Clock3, detail: 'Minutes entre deux créneaux vers l’hospitalisation' },
] as const;

function ServiceSetup({ state, disabled, send, onReview, onValidation }: {
  state: SessionState;
  disabled: boolean;
  send: (command: SessionCommand) => void;
  onReview: () => void;
  onValidation: () => void;
}) {
  const [values, setValues] = useState({
    beds: String(state.capacity.beds), doctors: String(state.replay ? demoServiceParameters.doctors : state.capacity.doctors),
    transferInterval: String(state.transferInterval),
  });

  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    send({ type: 'start', parameters: {
      beds: Number(values.beds), doctors: Number(values.doctors), transferInterval: Number(values.transferInterval),
    } });
  }

  return (
    <div className="service-welcome">
      <section className="welcome-intro" aria-labelledby="welcome-title">
        <div>
          <p className="welcome-role"><UsersRound size={17} aria-hidden="true" /> Ton rôle · Chef de service</p>
          <h1 id="welcome-title">Pilote ton service d’urgences</h1>
          <p>Choisis une action et observe ses effets sur l’attente des patients pendant une heure simulée.</p>
        </div>
        <img src="/avatars/mespi-accueil.png" alt="" width="290" height="290" />
        <div className="welcome-modes">
          <button className="button primary welcome-start" type="button" disabled={disabled}
            onClick={() => send({ type: 'open-replay' })}>
            <Play size={16} aria-hidden="true" /> Rejouer une journée synthétique
          </button>
          <button className="button secondary welcome-start" type="button" disabled={disabled} onClick={onValidation}>
            <ListChecks size={17} aria-hidden="true" /> Valider une journée synthétique
          </button>
        </div>
        <div className="exercise-list">
          <h2>Essayer un cas en pause</h2>
          {exercises.map(item => (
            <button type="button" key={item.minute} disabled={disabled}
              onClick={() => send({ type: 'exercise', minute: item.minute })}>
              <time>{formatTime(item.minute * 60, state.baselineHour)}</time>
              <span>{item.label}</span>
              <ArrowRight size={17} aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>
      <section className="service-setup" aria-labelledby="service-setup-title">
        <h2 id="service-setup-title">Préparer le service</h2>
        <p>Renseigne les ressources dont dispose ton équipe pour cette simulation.</p>
        <form className="service-setup-form" onSubmit={start}>
          {serviceFields.map(({ name, label, Icon, detail }) => (
            <label key={name} className="service-field">
              <span className="service-field-icon"><Icon size={20} aria-hidden="true" /></span>
              <span><strong>{label}</strong><small id={`setup-${name}`}>{detail}</small></span>
              <input name={name} aria-label={label} aria-describedby={`setup-${name}`} type="number" inputMode="numeric" min={1}
                max={serviceParameterMaximums[name]} step={1} required disabled={disabled} value={values[name]}
                onChange={event => setValues({ ...values, [name]: event.target.value })} />
            </label>
          ))}
          <div className="setup-options">
            <button type="button" className="text-button" disabled={disabled} onClick={() => setValues({
              beds: String(demoServiceParameters.beds), doctors: String(demoServiceParameters.doctors),
              transferInterval: String(demoServiceParameters.transferInterval),
            })}>Utiliser les valeurs de démo</button>
            <SpeedControl speed={state.speed} disabled={disabled} send={send} />
          </div>
          <button className="button primary welcome-start" type="submit" disabled={disabled}>
            {state.status === 'ready' ? 'Lancer la simulation' : 'Lancer une nouvelle simulation'}<ArrowRight size={19} aria-hidden="true" />
          </button>
          <p className="setup-note">Départ à 08:00 · Patients synthétiques</p>
        </form>
        {state.status === 'stopped' && <button className="text-button setup-review" type="button" onClick={onReview}>Revoir la dernière simulation</button>}
      </section>
    </div>
  );
}

function SpeedControl({ speed, disabled, send }: { speed: Speed; disabled: boolean; send: (command: SessionCommand) => void }) {
  return (
    <label className="speed-control">
      <Gauge size={17} aria-hidden="true" /><span>Vitesse</span>
      <select value={speed} disabled={disabled} onChange={event => send({ type: 'speed', speed: Number(event.target.value) as Speed })}>
        {speeds.map(option => <option key={option} value={option}>×{option}</option>)}
      </select>
    </label>
  );
}

function SimulationControls({ state, disabled, send, onSetup }: {
  state: SessionState;
  disabled: boolean;
  send: (command: SessionCommand) => void;
  onSetup: () => void;
}) {
  const { status, speed, elapsedSeconds } = state;
  const running = status === 'running';
  const active = running || status === 'paused';
  const atEnd = state.snapshot.minute === state.replay?.endMinute;

  return (
    <section className="control-panel" aria-label="Commandes de simulation">
      <div className="clock-block">
        <div className="clock-label"><Clock3 size={15} /> Heure simulée</div>
        <time className="clock-value" aria-label="Heure simulée">{formatTime(elapsedSeconds, state.baselineHour, true)}</time>
        <span className={`simulation-status status-${status}`}><span />{statusLabels[status]}</span>
      </div>
      <div className="controls">
        <div className="control-actions">
          {active ? <>
            <button className="button primary" type="button" disabled={disabled || atEnd} onClick={() => send({ type: running ? 'pause' : 'resume' })}>
              {running ? <><Pause size={16} />Mettre en pause</> : <><Play size={16} />Reprendre</>}
            </button>
            <button className="button secondary" type="button" disabled={disabled} onClick={() => send({ type: 'stop' })}>
              <Square size={14} />Arrêter
            </button>
          </> : <button className="button primary" type="button" onClick={onSetup}><RotateCcw size={16} />Préparer une nouvelle simulation</button>}
        </div>
        <SpeedControl speed={speed} disabled={disabled} send={send} />
      </div>
    </section>
  );
}

function ReplayControls({ state, disabled, send }: {
  state: SessionState & { replay: NonNullable<SessionState['replay']> };
  disabled: boolean;
  send: (command: SessionCommand) => void;
}) {
  const { replay, run, status, snapshot, baselineHour } = state;
  const { branch, endMinute } = replay;
  const [target, setTarget] = useState<number>();
  const minute = snapshot.minute;
  const selectedMinute = target ?? minute;
  const time = (value: number) => formatTime(value * 60, baselineHour);
  const atEnd = minute >= endMinute;
  const isBranch = branch !== undefined;

  useEffect(() => {
    if (isBranch) document.getElementById('replay-title')?.focus();
  }, [isBranch]);

  return (
    <section className="panel replay-panel" aria-labelledby="replay-title">
      <header>
        <h2 id="replay-title" tabIndex={-1}>
          {branch?.decision === 'variant' ? 'Transfert demandé' : branch ? decisionLabels[branch.decision] : 'Relecture de la journée synthétique'}
        </h2>
        <p>{branch
          ? `Essai de ${time(branch.startMinute)} à ${time(endMinute)}.`
          : `De ${time(0)} à ${time(endMinute)}. Mets en pause pour essayer une décision à l’heure affichée.`}</p>
        {branch?.extraTransferMinute !== undefined && <p>Créneau supplémentaire à {time(branch.extraTransferMinute)}.</p>}
        {branch?.doctorReinforcement && <p>Renfort de {time(branch.doctorReinforcement.startMinute)} à {time(branch.doctorReinforcement.endMinute)}.</p>}
      </header>
      {branch ? <progress className="replay-progress" max={endMinute - branch.startMinute}
        value={minute - branch.startMinute} aria-label="Progression de l’essai" />
        : <form className="replay-seek" onSubmit={event => {
          event.preventDefault();
          send({ type: 'seek-replay', run, minute: selectedMinute });
        }}>
          <label className="replay-time" htmlFor="replay-time">Aller à
            <input id="replay-time" type="time" value={time(selectedMinute).split(' ')[0]} disabled={disabled}
              onChange={event => {
                if (!event.target.value) return;
                const [hours, minutes] = event.target.value.split(':').map(Number);
                setTarget((endMinute + (hours - baselineHour) * 60 + minutes) % endMinute);
              }} />
            {selectedMinute + baselineHour * 60 >= 24 * 60 && <span>J+1</span>}
          </label>
          <input type="range" aria-label="Heure dans la journée" min={0} max={endMinute} value={selectedMinute}
            aria-valuetext={time(selectedMinute)} disabled={disabled}
            onChange={event => setTarget(Number(event.target.value))} />
          <button className="button secondary" type="submit" disabled={disabled}>Afficher cette heure</button>
        </form>}
      <div className="replay-actions">
        <button className="button secondary" type="button" disabled={disabled || status !== 'paused' || atEnd}
          onClick={() => send({ type: 'step-replay', run })}>Avancer d’une minute</button>
        {branch && <button className="button primary" type="button" disabled={disabled || status === 'stopped'}
          onClick={() => send({ type: 'rewind-decision', run })}>Revenir à {time(branch.startMinute)}</button>}
        {atEnd && <span role="status">{branch ? 'Fin de l’essai' : 'Fin de la journée'}</span>}
      </div>
    </section>
  );
}

function Situation({ state }: { state: SessionState }) {
  const { beds, doctorsAvailable, waiting, workflow } = state.snapshot;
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
      <p className="transfer-cadence">Un créneau de transfert toutes les {state.transferInterval} min</p>
      {workflow && <div className="workflow-status">
        <dl className="situation-rows">
          <div><dt>Infirmiers de tri disponibles</dt><dd>{workflow.nursesAvailable}/{workflow.nursesOnDuty}</dd></div>
          <div><dt>En attente de résultats</dt><dd>{workflow.awaitingResults}</dd></div>
          <div><dt>Résultats à examiner</dt><dd>{workflow.awaitingReview}</dd></div>
          <div><dt>Places libres en hospitalisation</dt><dd>{workflow.hospital.available}/{workflow.hospital.capacity}</dd></div>
        </dl>
        {workflow.nextShift && <p>Relève à {formatTime(workflow.nextShift.minute * 60, state.baselineHour)} · {workflow.nextShift.doctors} médecins · {workflow.nextShift.nurses} au tri</p>}
        {beds.boarding > 0 && workflow.hospital.available === 0 && (
          <p className="capacity-note"><CircleAlert size={16} aria-hidden="true" />
            <span>Hospitalisation complète. Un créneau de transfert seul ne libère aucun lit.</span>
          </p>
        )}
      </div>}
      {beds.available === 0 && doctorsAvailable > 0 && beds.boarding > 0 && (
        <p className="capacity-note"><CircleAlert size={16} aria-hidden="true" /><span>Des médecins sont libres, mais tous les lits sont occupés. Les patients en attente de transfert en occupent {beds.boarding}.</span></p>
      )}
    </section>
  );
}

function SituationBrief({ state, onAsk, onTest }: { state: DashboardState; onAsk: () => void; onTest: () => void }) {
  const { snapshot, forecast, capacity, status, comparison } = state;
  const full = snapshot.beds.available === 0;
  const atWarning = capacity.beds - snapshot.beds.available >= Math.ceil(capacity.beds * 0.75);
  const saturationRisk = (forecast?.reaching[100] ?? 0) > 0;
  const warningRisk = (forecast?.reaching[75] ?? 0) > 0;
  const emphasis = full ? ' critical' : warningRisk || atWarning ? ' caution' : '';
  const heading = full ? 'Tous les lits sont occupés' : saturationRisk ? 'Risque de saturation'
    : warningRisk || atWarning ? 'Occupation des lits sous surveillance' : 'Suivi du service';

  return (
    <section className={`situation-brief${emphasis}`} aria-labelledby="brief-title">
      <div className="situation-brief-icon">{emphasis ? <Bell size={22} /> : <Activity size={22} />}</div>
      <div className="situation-brief-copy">
        <h2 id="brief-title">{heading}</h2>
        {forecast ? <>
          <p>Projection à {forecast.horizonMinutes} min sur {forecast.count} futurs simulés · Calculée à <time>{formatTime(forecast.minute * 60, state.baselineHour)}</time></p>
          <ul aria-label="Franchissements dans les futurs simulés">
            <li><strong>{forecast.reaching[100]} sur {forecast.count}</strong> atteignent 100 %</li>
            <li><strong>{forecast.reaching[75]} sur {forecast.count}</strong> atteignent au moins 75 %</li>
          </ul>
        </> : <p>{full ? `${snapshot.beds.boarding} patients occupent encore un lit en attendant leur transfert.`
          : atWarning ? 'Le seuil de vigilance de 75 % est atteint.' : 'Demande un point d’équipe pour comprendre les files et les transferts.'}</p>}
      </div>
      <div className="situation-brief-actions">
        <button type="button" className="button secondary" onClick={onAsk}><UsersRound size={17} aria-hidden="true" />Point d’équipe</button>
        {status === 'running' && !state.replay && <button type="button" className="button primary" onClick={onTest}><GitCompareArrows size={17} aria-hidden="true" />Comparer les options</button>}
        {comparison && status !== 'paused' && <a className="comparison-link" href="#comparaison">Voir le comparatif</a>}
      </div>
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
          <p>Tu joues le chef de service. Demande un point à la mascotte et décide quand comparer les options.</p>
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
  const [chatPrompt, setChatPrompt] = useState<{ text: string }>();
  const [reviewRun, setReviewRun] = useState<number>();
  const [validationOpen, setValidationOpen] = useState(false);
  const voice = useAvatarVoice(state);
  const voiceLabel = !voice.supported ? 'Voix indisponible' : voice.enabled ? 'Couper le son' : 'Activer la voix';

  function sendSimulationCommand(command: SessionCommand) {
    const changesView = ['open-replay', 'exercise', 'stop', 'seek-replay', 'play-decision', 'rewind-decision'].includes(command.type);
    if (command.type === 'pause' || changesView) voice.interrupt?.();
    if (changesView) {
      if (command.type !== 'play-decision') window.scrollTo(0, 0);
      setChatOpen(false);
      setChatPrompt(undefined);
    }
    void send(command);
  }

  function openChat(text?: string) {
    if (text) setChatPrompt({ text });
    setChatOpen(true);
  }

  const showSetup = state?.status === 'ready' || (state?.status === 'stopped' && state.run !== reviewRun);

  const comparison = state && (
    <ScenarioComparison key={state.run} state={state} send={sendSimulationCommand} disabled={!connected || busy} />
  );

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
        {error && <p className="command-error" role="alert">{error}</p>}
        {voice.error && <p className="command-error" role="status">{voice.error}</p>}
        {validationOpen ? <DayValidationView onBack={() => setValidationOpen(false)} /> : state && showSetup ? (
          <ServiceSetup key={state.run} state={state} disabled={!connected || busy} send={sendSimulationCommand}
            onReview={() => setReviewRun(state.run)} onValidation={() => setValidationOpen(true)} />
        ) : state ? (
          <>
            <div className="page-heading">
              <h1>Service des urgences</h1>
              <span><Activity size={15} aria-hidden="true" /> Simulation sur données synthétiques</span>
            </div>
            <SimulationControls state={state} disabled={!connected || busy} send={sendSimulationCommand} onSetup={() => setReviewRun(undefined)} />
            {state.replay && <ReplayControls key={`replay-${state.run}`} state={{ ...state, replay: state.replay }}
              disabled={!connected || busy || state.status === 'stopped'} send={sendSimulationCommand} />}
            <SituationBrief state={state} onAsk={() => openChat('Fais le point avec l’équipe')} onTest={() => sendSimulationCommand({ type: 'pause' })} />
            {state.status === 'paused' && comparison}
            {state.replayComparison && <ReplayComparison key={`plans-${state.run}`} state={state} comparison={state.replayComparison} />}
            <div className={`workspace${state.replayComparison ? ' workspace-branches' : ''}`}>
              {!state.replayComparison && <ServiceMap key={state.run} state={state} />}
              <aside className="operational-sidebar" aria-label="Suivi du service">
                <Situation state={state} />
                <ActivityTimeline state={state} />
              </aside>
            </div>
            {state.status !== 'paused' && comparison}
            <TeamPanel state={state} onOpenChat={() => openChat()} />
            <AlertsPanel alerts={state.alerts} baselineHour={state.baselineHour} />
            <AvatarChat avatar={state.replay ? { ...state.avatar, messages: state.avatar.messages.filter(message => message.run === state.run) } : state.avatar}
              voiceExpression={voice.expression} baselineHour={state.baselineHour} run={state.run} connected={connected}
              open={chatOpen} prompt={chatPrompt} onOpenChange={setChatOpen} />
          </>
        ) : <p className="loading" role="status">Chargement du tableau de bord…</p>}
      </main>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<Dashboard />);
