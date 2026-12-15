import { generatePatientArrivals, type ArrivalInterval } from './patient-arrivals.ts';
import { createSimulation, type DoctorReinforcement, type PatientArrival, type Simulation, type SimulationSnapshot } from './simulation.ts';
import { demoServiceParameters, isServiceParameters } from './simulation-protocol.ts';
import type {
  ComparisonState, OccupancyAlert, OccupancyForecast, PatientEvent, ScenarioResult, ServiceParameters, SessionCommand, SessionState, SessionStatus, Speed,
} from './simulation-protocol.ts';

const baselineHour = 8;
const demoSeed = 17;
const comparisonHorizon = 60;
const reinforcementDuration = 30;
const futureCount = 50;
const forecastHorizon = 30;
const alertHistoryLimit = 50;
const activityHistoryLimit = 36;

interface Run {
  id: number;
  parameters: ServiceParameters;
  status: SessionStatus;
  engine: Simulation;
  snapshot: SimulationSnapshot;
  elapsedMs: number;
  alerts: OccupancyAlert[];
  activity: PatientEvent[];
  comparison: ComparisonState | null;
  projection?: { engine: Simulation; through: number; crossings: OccupancyForecast[] };
}

function demoArrivalInterval(minute: number): ArrivalInterval {
  const minuteOfDay = (baselineHour * 60 + minute) % (24 * 60);
  if (minuteOfDay >= 8 * 60 && minuteOfDay < 9 * 60 + 30) return [1, 8];
  if (minuteOfDay >= 9 * 60 + 30 && minuteOfDay < 18 * 60) return [5, 12];
  return [8, 15];
}

function* transferSlots(transferInterval: number, extraMinute?: number) {
  for (let minute = transferInterval; ; minute += transferInterval) {
    if (extraMinute !== undefined && extraMinute > minute - transferInterval && extraMinute <= minute) yield extraMinute;
    yield minute;
  }
}

function createEngine({ beds, doctors, transferInterval }: ServiceParameters,
  options: { extraTransferMinute?: number; doctorReinforcement?: DoctorReinforcement; arrivals?: Iterable<PatientArrival> } = {}) {
  return createSimulation({
    beds, doctors,
    arrivals: options.arrivals ?? generatePatientArrivals(demoSeed, demoArrivalInterval),
    transferSlots: transferSlots(transferInterval, options.extraTransferMinute),
    doctorReinforcement: options.doctorReinforcement,
  });
}

function createRun(id: number, parameters: ServiceParameters): Run {
  const engine = createEngine(parameters);
  return {
    id, parameters: { ...parameters }, engine, snapshot: engine.getSnapshot(), status: 'ready', elapsedMs: 0,
    alerts: [], activity: [], comparison: null,
  };
}

function forecastOccupancy(run: Run): SessionState['forecast'] {
  const forecast: SessionState['forecast'] = { horizonMinutes: forecastHorizon, crossings: [] };
  if (run.status === 'ready' || run.status === 'stopped') return forecast;

  const minute = run.snapshot.minute;
  const target = minute + forecastHorizon;
  const projection = run.projection ??= { engine: createEngine(run.parameters), through: -1, crossings: [] };
  if (target > projection.through) {
    projection.crossings = projection.crossings.filter(crossing => crossing.minute > minute);
    for (const event of projection.engine.advanceTo(target).events) {
      if (event.type === 'occupancy-alert' && event.minute > minute) {
        const { minute, threshold, occupied } = event;
        projection.crossings.push({ minute, threshold, occupied });
      }
    }
    projection.through = target;
  }

  const bedCount = run.parameters.beds;
  const occupied = bedCount - run.snapshot.beds.available;
  for (const crossing of projection.crossings) {
    if (occupied >= Math.ceil(bedCount * crossing.threshold / 100)) continue;
    if (!forecast.crossings.some(item => item.threshold === crossing.threshold)) forecast.crossings.push(crossing);
  }
  return forecast;
}

function projectWindow(parameters: ServiceParameters, startMinute: number, endMinute: number,
  options?: Parameters<typeof createEngine>[1]) {
  const engine = createEngine(parameters, options);
  const { transferInterval } = parameters;
  let { snapshot } = engine.advanceTo(startMinute);
  const initial = snapshot.metrics;
  let saturatedMinutes = 0;
  let transferOpportunity: number | undefined;
  for (let minute = startMinute + 1; minute <= endMinute; minute += 1) {
    if (snapshot.beds.available === 0) saturatedMinutes += 1;
    if (transferOpportunity === undefined && snapshot.beds.boarding > 0 && (transferInterval === 1 || minute % transferInterval !== 0)) {
      transferOpportunity = minute;
    }
    ({ snapshot } = engine.advanceTo(minute));
  }
  const metrics: ScenarioResult = {
    waitingMinutes: snapshot.metrics.waitingMinutes - initial.waitingMinutes,
    boardingMinutes: snapshot.metrics.boardingMinutes - initial.boardingMinutes,
    transfers: snapshot.metrics.transfers - initial.transfers,
    saturatedMinutes,
  };
  return { metrics, transferOpportunity };
}

function compareDecisions(run: Run): ComparisonState {
  const startMinute = run.snapshot.minute;
  const endMinute = startMinute + comparisonHorizon;
  const { transferInterval } = run.parameters;
  const reference = projectWindow(run.parameters, startMinute, endMinute);
  const nextMinute = startMinute + 1;
  const extraTransferMinute = reference.transferOpportunity
    ?? (transferInterval > 1 && nextMinute % transferInterval === 0 ? nextMinute + 1 : nextMinute);
  const variant = projectWindow(run.parameters, startMinute, endMinute, { extraTransferMinute });
  const doctorReinforcement = { startMinute: nextMinute, endMinute: nextMinute + reinforcementDuration };
  const reinforcement = projectWindow(run.parameters, startMinute, endMinute, { doctorReinforcement });
  const simulatedFutures = compareFutureSaturation(run.parameters, startMinute, endMinute, extraTransferMinute, doctorReinforcement);
  return { startMinute, endMinute, extraTransferMinute, doctorReinforcement,
    reference: reference.metrics, variant: variant.metrics, reinforcement: reinforcement.metrics, simulatedFutures };
}

function compareFutureSaturation(parameters: ServiceParameters, startMinute: number, endMinute: number,
  extraTransferMinute: number, doctorReinforcement: DoctorReinforcement): ComparisonState['simulatedFutures'] {
  // Replay the observed arrivals to recover consultations and transfers already in progress.
  const history: PatientArrival[] = [];
  for (const arrival of generatePatientArrivals(demoSeed, demoArrivalInterval)) {
    if (arrival.minute > startMinute) break;
    history.push(arrival);
  }
  const after = { minute: startMinute, lastArrivalMinute: history.at(-1)!.minute, lastRank: history.length };
  const withoutSaturation = { reference: 0, variant: 0, reinforcement: 0 };
  const options = [
    { key: 'reference' }, { key: 'variant', extraTransferMinute }, { key: 'reinforcement', doctorReinforcement },
  ] as const;

  for (let index = 1; index <= futureCount; index += 1) {
    const arrivals = [...history];
    const seed = Math.imul(index, 0x9e3779b9) >>> 0;
    for (const arrival of generatePatientArrivals(seed, demoArrivalInterval, after)) {
      if (arrival.minute > endMinute) break;
      arrivals.push(arrival);
    }

    for (const { key, ...intervention } of options) {
      const engine = createEngine(parameters, { ...intervention, arrivals });
      const { snapshot } = engine.advanceTo(startMinute + 1);
      if (snapshot.beds.available === 0) continue;
      const { events } = engine.advanceTo(endMinute);
      if (!events.some(event => event.type === 'occupancy-alert' && event.threshold === 100)) withoutSaturation[key] += 1;
    }
  }
  return { count: futureCount, withoutSaturation };
}

function advanceEngine(run: Run, minute: number) {
  const { snapshot, events } = run.engine.advanceTo(minute);
  run.snapshot = snapshot;
  for (const event of events) {
    if (event.type === 'occupancy-alert') run.alerts.unshift(event);
    else run.activity.unshift(event);
  }
  run.alerts.length = Math.min(run.alerts.length, alertHistoryLimit);
  run.activity.length = Math.min(run.activity.length, activityHistoryLimit);
}

function advanceRun(run: Run, simulatedMs: number) {
  if (run.status !== 'running') return;
  run.elapsedMs += simulatedMs;
  const target = Math.floor(run.elapsedMs / 60_000);

  if (target > run.snapshot.minute) advanceEngine(run, target);
}

export function createSession(now = () => performance.now()) {
  let nextRunId = 0;
  let run = createRun(nextRunId++, demoServiceParameters);
  let speed: Speed = 60;
  let lastSample = now();

  function advanceClock() {
    const sample = now();
    const simulatedMs = (sample - lastSample) * speed;
    advanceRun(run, simulatedMs);
    lastSample = sample;
  }

  function state(): SessionState {
    const { id, status, elapsedMs, snapshot, alerts, activity, comparison } = run;
    const { beds, doctors, transferInterval } = run.parameters;
    return {
      run: id, status, speed, elapsedSeconds: Math.floor(elapsedMs / 1_000), baselineHour,
      capacity: { beds, doctors }, transferInterval, snapshot, alerts: [...alerts], activity: [...activity], forecast: forecastOccupancy(run), comparison,
      nextTransferMinute: (Math.floor(snapshot.minute / transferInterval) + 1) * transferInterval,
    };
  }

  return {
    read(): SessionState {
      advanceClock();
      return state();
    },
    dispatch(command: SessionCommand): SessionState | undefined {
      advanceClock();
      switch (command.type) {
        case 'start':
          if (run.status !== 'ready' && run.status !== 'stopped') return;
          if (command.parameters !== undefined && !isServiceParameters(command.parameters)) return;
          run = createRun(nextRunId++, command.parameters ?? run.parameters);
          run.status = 'running';
          advanceEngine(run, 0);
          break;
        case 'pause':
          if (run.status !== 'running') return;
          run.status = 'paused';
          break;
        case 'resume':
          if (run.status !== 'paused') return;
          run.status = 'running';
          break;
        case 'stop':
          if (run.status !== 'running' && run.status !== 'paused') return;
          run.status = 'stopped';
          break;
        case 'launch-variant':
          if (run.status !== 'running' && run.status !== 'paused') return;
          run.comparison = compareDecisions(run);
          break;
        case 'speed':
          speed = command.speed;
          break;
      }
      return state();
    },
  };
}
