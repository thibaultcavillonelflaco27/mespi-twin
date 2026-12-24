import { useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, BedSingle, DoorOpen, Footprints, Hospital, Map as MapIcon, UserRound } from 'lucide-react';
import type { BedPosition, PatientPosition, Severity } from '../simulation.ts';
import { patientEventLabels as eventLabels, type PatientEvent, type SessionState } from '../simulation-protocol.ts';
import { formatTime } from '../simulation-time.ts';

const severityLabels: Record<Severity, string> = { critical: 'Critique', urgent: 'Urgent', standard: 'Standard' };

type Selection = { kind: 'bed'; id: number } | { kind: 'patient'; id: string };
type MapState = Pick<SessionState, 'snapshot' | 'activity' | 'baselineHour'> & { capacity: Pick<SessionState['capacity'], 'beds'> };

function bedLabel(id: number) {
  return `Lit ${String(id).padStart(2, '0')}`;
}

function markerLabel(patient: PatientPosition) {
  return `Patient ${patient.id} · ${severityLabels[patient.severity]}`;
}

const phaseLabels = {
  consultation: 'En consultation',
  results: 'En attente de résultats',
  'review-wait': 'Résultats à examiner',
  boarding: 'En attente de transfert',
};

function mapPoint(element: HTMLElement, map: HTMLElement) {
  const point = { x: element.offsetWidth / 2, y: element.offsetHeight / 2 };
  for (let ancestor: HTMLElement | null = element; ancestor && ancestor !== map; ancestor = ancestor.offsetParent as HTMLElement | null) {
    point.x += ancestor.offsetLeft;
    point.y += ancestor.offsetTop;
  }
  return point;
}

function BedBox({ bed, selected, inspectionId, differs, onSelect }: {
  bed: BedPosition; selected: boolean; inspectionId: string; differs: boolean; onSelect: () => void;
}) {
  const { occupant } = bed;
  const label = occupant?.phase === 'boarding' ? 'Attente transfert'
    : occupant?.phase === 'consultation' ? 'Consultation' : occupant ? phaseLabels[occupant.phase] : 'Disponible';
  return (
    <button className={`bed-box box-${occupant?.phase ?? 'free'}`} type="button" aria-pressed={selected} aria-controls={inspectionId}
      data-difference={differs || undefined}
      aria-description={differs ? 'Ce lit diffère entre les deux plans.' : undefined}
      aria-label={`${bedLabel(bed.id)}, ${label}${occupant ? `, patient ${occupant.id}` : ''}`} onClick={onSelect}>
      <span className="box-number">{bedLabel(bed.id)}</span>
      <span className="box-equipment" aria-hidden="true"><span className="bed-drawing"><i /><b /></span><span className="bedside-monitor" /></span>
      {occupant && <span className="bed-patient" data-patient-marker={occupant.id} data-zone="bed"><UserRound size={12} />{occupant.id}</span>}
      <span className="box-status">{label}</span>
    </button>
  );
}

function Exit({ title, Icon, event, baselineHour, places }: {
  title: string; Icon: typeof Hospital; event?: PatientEvent; baselineHour: number; places?: string;
}) {
  return (
    <div className="map-exit">
      <Icon aria-hidden="true" size={19} /><strong>{title}</strong>
      {places && <span className="hospital-places">{places}</span>}
      {event ? <span className="exit-patient" data-patient-marker={event.patientId} data-zone="exit">
        {event.patientId} <time>{formatTime(event.minute * 60, baselineHour)}</time>
      </span> : <span className="exit-empty">Aucun passage</span>}
    </div>
  );
}

function SelectionDetails({ state, selection }: { state: MapState; selection: Selection | null }) {
  if (!selection) return <p>Sélectionne un lit ou un patient pour suivre son état.</p>;
  const { positions, workflow } = state.snapshot;
  const bed = positions.beds.find(item => selection.kind === 'bed' ? item.id === selection.id : item.occupant?.id === selection.id);
  const label = selection.kind === 'bed' ? bedLabel(selection.id) : `Patient ${selection.id}`;
  const inTriage = workflow?.inTriage.find(item => item.id === selection.id);
  const awaitingTriage = workflow?.awaitingTriage.find(item => item.id === selection.id);
  const patient = bed?.occupant ?? positions.waiting.find(item => item.id === selection.id) ?? inTriage ?? awaitingTriage;
  const event = selection.kind === 'patient' ? state.activity.find(item => item.patientId === selection.id) : undefined;
  let detail = 'Disponible';

  if (patient) {
    const phase = bed?.occupant?.phase;
    const status = phase ? phaseLabels[phase] : inTriage ? 'En cours de tri' : awaitingTriage ? 'En attente de tri' : 'En salle d’attente';
    const identity = inTriage || awaitingTriage ? `Patient ${patient.id}` : markerLabel(patient);
    detail = `${status} depuis ${formatTime(patient.sinceMinute * 60, state.baselineHour)} · ${identity}`;
  } else if (selection.kind === 'patient') {
    detail = event ? `${eventLabels[event.type]} à ${formatTime(event.minute * 60, state.baselineHour)}` : 'Hors des zones affichées';
  }

  return <p><strong>{label}</strong><span>{detail}</span></p>;
}

export function ServiceMap({ state, title = 'Plan du service', id, changedBeds }: {
  state: MapState; title?: string; id?: string; changedBeds?: ReadonlySet<number>;
}) {
  const identifier = useId();
  const titleId = `${identifier}-title`;
  const inspectionId = `${identifier}-inspection`;
  const waitingId = `${identifier}-waiting`;
  const triageId = `${identifier}-triage`;
  const differenceId = `${identifier}-difference`;
  const { positions, minute, workflow } = state.snapshot;
  const [selection, setSelection] = useState<Selection | null>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const entranceRef = useRef<HTMLDivElement>(null);
  const corridorRef = useRef<HTMLDivElement>(null);
  const lastMinute = useRef(-1);
  const lastPositions = useRef(new Map<string, { x: number; y: number; zone: string }>());
  const split = Math.ceil(positions.beds.length / 2);
  const recentTransfer = state.activity.find(event => event.type === 'transfer');
  const recentExit = state.activity.find(event => event.type === 'discharge' || event.type === 'redirect');
  const selectedBed = positions.beds.find(bed => selection?.kind === 'bed'
    ? bed.id === selection.id
    : selection?.id !== undefined && bed.occupant?.id === selection.id);
  const occupied = state.capacity.beds - state.snapshot.beds.available;
  const full = occupied === state.capacity.beds;
  const onAlert = occupied >= Math.ceil(state.capacity.beds * 0.75);

  useLayoutEffect(() => {
    const map = mapRef.current;
    const entrance = entranceRef.current;
    const corridor = corridorRef.current;
    if (!map || !entrance || !corridor || lastMinute.current === minute) return;
    const nextPositions = new Map<string, { x: number; y: number; zone: string }>();
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const arrivalIds = new Set(state.activity.filter(event => event.type === 'arrival' && event.minute > lastMinute.current).map(event => event.patientId));
    const { y: passage } = mapPoint(corridor, map);
    const entry = mapPoint(entrance, map);
    for (const element of map.querySelectorAll<HTMLElement>('[data-patient-marker]')) {
      const id = element.dataset.patientMarker!;
      const point = { ...mapPoint(element, map), zone: element.dataset.zone! };
      const previous = lastPositions.current.get(id) ?? (arrivalIds.has(id) ? { ...entry, zone: 'entry' } : undefined);
      nextPositions.set(id, point);
      if (reduceMotion || !previous || previous.zone === point.zone) continue;

      // Draw the marker above the room walls so that transfers remain visible across boxes.
      const marker = document.createElement('span');
      marker.className = `moving-patient moving-${point.zone}`;
      marker.textContent = id;
      marker.setAttribute('aria-hidden', 'true');
      map.append(marker);
      const waypoints = point.zone === 'waiting' || previous.zone === 'entry'
        ? [previous, point]
        : [previous, { x: previous.x, y: passage }, { x: point.x, y: passage }, point];
      const motion = marker.animate(waypoints.map(({ x, y }) => ({ transform: `translate(${x}px, ${y}px) translate(-50%, -50%)` })),
        { duration: waypoints.length === 2 ? 400 : 660, easing: 'ease-out' });
      const reveal = element.animate([{ opacity: 0 }, { opacity: 0 }, { opacity: 1 }],
        { duration: waypoints.length === 2 ? 400 : 660 });
      const removeMarker = () => { marker.remove(); reveal.cancel(); };
      motion.onfinish = removeMarker;
      motion.oncancel = removeMarker;
    }
    lastPositions.current = nextPositions;
    lastMinute.current = minute;
  }, [minute, state.activity]);

  function renderBeds(beds: BedPosition[]) {
    return beds.map(bed => <BedBox key={bed.id} bed={bed} selected={selectedBed?.id === bed.id}
      inspectionId={inspectionId} differs={changedBeds?.has(bed.id) ?? false}
      onSelect={() => select({ kind: 'bed', id: bed.id })} />);
  }

  function select(next: Selection) {
    setSelection(previous => previous?.kind === next.kind && previous.id === next.id ? null : next);
  }

  function patientMarkers(patients: PatientPosition[], zone: 'waiting' | 'triage') {
    return <div className="waiting-patients">
      {patients.slice(0, 8).map(patient => <button key={patient.id} type="button" data-patient-marker={patient.id} data-zone={zone}
        className={`waiting-patient${zone === 'waiting' ? ` patient-${patient.severity}` : ''}`}
        aria-label={zone === 'waiting' ? markerLabel(patient) : `Patient ${patient.id}`}
        aria-pressed={selection?.kind === 'patient' && selection.id === patient.id}
        aria-controls={inspectionId} onClick={() => select({ kind: 'patient', id: patient.id })}>
        <UserRound size={13} aria-hidden="true" />{patient.id}
      </button>)}
      {patients.length > 8 && <span className="waiting-overflow">+{patients.length - 8}</span>}
    </div>;
  }

  return (
    <section className="spatial-panel" id={id} aria-labelledby={titleId} aria-describedby={changedBeds?.size ? differenceId : undefined}>
      <header className="spatial-heading">
        <h2 id={titleId}><MapIcon size={19} aria-hidden="true" /> {title}</h2>
        {onAlert ? <span className={`map-alert ${full ? 'danger' : 'warning'}`}><i />{full ? 'Saturation des lits' : 'Occupation ≥ 75 %'}</span>
          : <span>Vue schématique</span>}
      </header>
      <div className={`map-inspection${selection ? ' is-selected' : ''}`} id={inspectionId} role="status">
        <BedSingle size={17} aria-hidden="true" />
        <SelectionDetails state={state} selection={selection} />
      </div>
      <div className="floor" ref={mapRef}>
        <div className="map-entrance" ref={entranceRef}><ArrowDownRight size={17} aria-hidden="true" /> {workflow ? 'Entrée' : 'Entrée et tri'}</div>
        <section className="map-waiting" aria-labelledby={waitingId}>
          {workflow && <section className="map-triage" aria-labelledby={triageId}>
            <div className="room-heading"><h3 id={triageId}>Tri infirmier</h3></div>
            <p>{workflow.inTriage.length} en cours · {workflow.awaitingTriage.length} en attente</p>
            {patientMarkers([...workflow.inTriage, ...workflow.awaitingTriage], 'triage')}
          </section>}
          <div className="room-heading"><h3 id={waitingId}>Salle d’attente</h3><span>{positions.waiting.length}</span></div>
          {positions.waiting.length ? patientMarkers(positions.waiting, 'waiting') : <p>Aucun patient</p>}
          <div className="waiting-benches" aria-hidden="true"><i /><i /></div>
        </section>
        <h3 className="consultation-heading">Boxes de consultation</h3>
        <div className="box-row north" aria-label="Boxes, rangée nord">{renderBeds(positions.beds.slice(0, split))}</div>
        <div className="map-corridor" ref={corridorRef}><Footprints size={15} aria-hidden="true" /><span>Circulation principale</span><ArrowRight size={17} aria-hidden="true" /></div>
        <div className="box-row south" aria-label="Boxes, rangée sud">{renderBeds(positions.beds.slice(split))}</div>
        <section className="map-exits" aria-label="Sorties du service">
          <div className="exit-heading"><ArrowUpRight size={15} aria-hidden="true" /> Sorties</div>
          <Exit title="Hospitalisation" Icon={Hospital} event={recentTransfer} baselineHour={state.baselineHour}
            places={workflow && `${workflow.hospital.available} / ${workflow.hospital.capacity} places libres`} />
          <Exit title="Sortie et réorientation" Icon={DoorOpen} event={recentExit} baselineHour={state.baselineHour} />
        </section>
      </div>
      <div className="map-footer">
        <ul className="map-legend" aria-label="Légende des lits">
          <li><i className="mark-free" />Disponible</li><li><i className="mark-consultation" />En consultation</li>
          {workflow && <li><i className="mark-results" />Attente des résultats ou de leur lecture</li>}
          <li><i className="mark-boarding" />En attente de transfert</li>
          {!!changedBeds?.size && <li id={differenceId}><i className="mark-difference" />Lit différent entre les deux plans</li>}
        </ul>
      </div>
    </section>
  );
}

export function ActivityTimeline({ state }: { state: SessionState }) {
  const events = state.activity.filter(event => event.type !== 'arrival').slice(0, 5);
  return (
    <section className="panel activity-panel" aria-labelledby="activity-title">
      <h2 id="activity-title">Derniers mouvements</h2>
      {events.length ? <ol className="activity-list">
        {events.map(event => <li key={`${event.minute}-${event.patientId}-${event.type}`}>
          <i className={`event-${event.type}`} aria-hidden="true" />
          <div><strong>{eventLabels[event.type]}</strong><span>Patient {event.patientId}{'bedId' in event ? ` · ${bedLabel(event.bedId)}` : ''}</span></div>
          <time>{formatTime(event.minute * 60, state.baselineHour)}</time>
        </li>)}
      </ol> : <p className="empty-activity">Les mouvements apparaissent au démarrage.</p>}
    </section>
  );
}
