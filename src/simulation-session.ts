import { generatePatientArrivals, type ArrivalInterval } from './patient-arrivals.ts';
import { createSimulation, type DoctorReinforcement, type PatientArrival, type Simulation, type SimulationSnapshot } from './simulation.ts';
import { demoServiceParameters, exercises, isServiceParameters, replayDayMinutes } from './simulation-protocol.ts';
import { syntheticWorkflow, withSyntheticCare } from './synthetic-workflow.ts';
import type {
  ComparisonState, Decision, WaitEffect, OccupancyAlert, OccupancyForecast, PatientEvent, ScenarioResult, ServiceParameters, SessionCommand, SessionState, SessionStatus, Speed,
} from './simulation-protocol.ts';

const baselineHour = 8;
const demoSeed = 17;
const comparisonHorizon = 60;
const reinforcementDuration = 30;
const futureCount = 50;
const forecastHorizon = 30;
const forecastRefreshMinutes = 5;
const alertHistoryLimit = 50;
const activityHistoryLimit = 36;

interface SimulationTrack {
  engine: Simulation;
  snapshot: SimulationSnapshot;
  alerts: OccupancyAlert[];
  activity: PatientEvent[];
}

interface Run extends SimulationTrack {
  id: number;
  parameters: ServiceParameters;
  status: SessionStatus;
  elapsedMs: number;
  comparison: ComparisonState | null;
  forecast?: OccupancyForecast;
  replay?: NonNullable<SessionState['replay']>;
  checkpointMs?: number;
  reference?: SimulationTrack;
  transfersAtStart?: number;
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
  options: { extraTransferMinute?: number; doctorReinforcement?: DoctorReinforcement; arrivals?: Iterable<PatientArrival>; detailed?: boolean } = {}) {
  const arrivals = options.arrivals ?? generatePatientArrivals(demoSeed, demoArrivalInterval);
  return createSimulation({
    beds, doctors,
    arrivals: options.detailed ? withSyntheticCare(arrivals) : arrivals,
    transferSlots: transferSlots(transferInterval, options.extraTransferMinute),
    doctorReinforcement: options.doctorReinforcement,
    workflow: options.detailed ? syntheticWorkflow(doctors) : undefined,
  });
}

function createTrack(engine: Simulation): SimulationTrack {
  return { engine, snapshot: engine.getSnapshot(), alerts: [], activity: [] };
}

function createRun(id: number, parameters: ServiceParameters, replay?: Run['replay']): Run {
  return {
    ...createTrack(createEngine(parameters, { ...replay?.branch, detailed: !!replay })),
    id, parameters: { ...parameters }, status: 'ready', elapsedMs: 0, comparison: null, replay,
  };
}

function forecastOccupancy(run: Run): SessionState['forecast'] {
  if (run.status === 'ready' || run.status === 'stopped') return null;

  const minute = run.snapshot.minute;
  const endMinute = Math.min(minute + forecastHorizon, run.replay?.endMinute ?? Infinity);
  if (endMinute === minute) return null;
  if (run.forecast && (run.forecast.minute === minute
    || (run.status === 'running' && minute - run.forecast.minute < forecastRefreshMinutes))) return run.forecast;

  const reaching = { 75: 0, 100: 0 };
  for (const arrivals of sampleFutureArrivals(minute, endMinute)) {
    const engine = createEngine(run.parameters, { ...run.replay?.branch, arrivals, detailed: !!run.replay });
    const { threshold } = projectFuture(engine, run.parameters.beds, minute, endMinute);
    if (threshold >= 75) reaching[75] += 1;
    if (threshold === 100) reaching[100] += 1;
  }
  return run.forecast = { minute, horizonMinutes: endMinute - minute, count: futureCount, reaching };
}

function projectWindow(parameters: ServiceParameters, startMinute: number, endMinute: number,
  options?: Parameters<typeof createEngine>[1]) {
  const engine = createEngine(parameters, options);
  let { snapshot } = engine.advanceTo(startMinute);
  const initial = snapshot.metrics;
  let saturatedMinutes = 0;
  for (let minute = startMinute + 1; minute <= endMinute; minute += 1) {
    if (snapshot.beds.available === 0) saturatedMinutes += 1;
    ({ snapshot } = engine.advanceTo(minute));
  }
  const metrics: ScenarioResult = {
    waitingMinutes: snapshot.metrics.waitingMinutes - initial.waitingMinutes,
    boardingMinutes: snapshot.metrics.boardingMinutes - initial.boardingMinutes,
    transfers: snapshot.metrics.transfers - initial.transfers,
    saturatedMinutes,
  };
  return metrics;
}

function decisionContext({ beds, doctorsAvailable, positions }: SimulationSnapshot) {
  if (beds.available === 0 && beds.boarding > 0) {
    return 'Tous les lits sont pris. Un transfert peut libérer une place pour une consultation si un médecin est disponible.';
  }
  if (positions.waiting.length && beds.available > 0 && doctorsAvailable === 0) {
    return 'Des lits sont libres, mais tous les médecins sont occupés. Un renfort peut commencer une consultation dans un lit libre.';
  }
  if (beds.available === 0) return 'Tous les lits sont utilisés en consultation. Un transfert exige une décision d’hospitalisation préalable.';
  if (beds.boarding > 0) return 'Un patient admis garde son lit jusqu’à son transfert vers un service d’hospitalisation.';
  return 'Personne n’attend de transfert au départ. Un créneau supplémentaire reste inutilisé si personne ne peut partir à cette heure.';
}

function compareDecisions(run: Run, delay = 1, decision?: Decision): ComparisonState {
  const { minute: startMinute, beds, positions } = run.snapshot;
  const endMinute = startMinute + comparisonHorizon;
  const extraTransferMinute = startMinute + delay;
  const nextMinute = startMinute + 1;
  const doctorReinforcement = { startMinute: nextMinute, endMinute: nextMinute + reinforcementDuration };
  const focus = positions.waiting.length === 0 && beds.boarding > 0 ? 'boardingMinutes' : 'waitingMinutes';
  return {
    startMinute, endMinute, extraTransferMinute, doctorReinforcement, decision, focus, context: decisionContext(run.snapshot),
    reference: projectWindow(run.parameters, startMinute, endMinute),
    variant: projectWindow(run.parameters, startMinute, endMinute, { extraTransferMinute }),
    reinforcement: projectWindow(run.parameters, startMinute, endMinute, { doctorReinforcement }),
    simulatedFutures: compareFutures(run.parameters, startMinute, endMinute, extraTransferMinute, doctorReinforcement),
  };
}

function* sampleFutureArrivals(startMinute: number, endMinute: number) {
  // Replay the observed arrivals to recover consultations and transfers already in progress.
  const history: PatientArrival[] = [];
  for (const arrival of generatePatientArrivals(demoSeed, demoArrivalInterval)) {
    if (arrival.minute > startMinute) break;
    history.push(arrival);
  }
  const after = { minute: startMinute, lastArrivalMinute: history.at(-1)!.minute, lastRank: history.length };
  for (let index = 1; index <= futureCount; index += 1) {
    const arrivals = [...history];
    const seed = Math.imul(index, 0x9e3779b9) >>> 0;
    for (const arrival of generatePatientArrivals(seed, demoArrivalInterval, after)) {
      if (arrival.minute > endMinute) break;
      arrivals.push(arrival);
    }
    yield arrivals;
  }
}

function projectFuture(engine: Simulation, beds: number, startMinute: number, endMinute: number) {
  // The first complete minute counts for saturation, even if the service was full at the decision.
  const initial = engine.advanceTo(startMinute).snapshot.metrics;
  const first = engine.advanceTo(startMinute + 1).snapshot;
  const { snapshot, events } = engine.advanceTo(endMinute);
  const alerts = events.filter(event => event.type === 'occupancy-alert');
  const full = first.beds.available === 0 || alerts.some(alert => alert.threshold === 100);
  const warning = beds - first.beds.available >= Math.ceil(beds * 0.75) || alerts.length > 0;
  return {
    threshold: full ? 100 : warning ? 75 : 0,
    waitingMinutes: snapshot.metrics.waitingMinutes - initial.waitingMinutes,
    boardingMinutes: snapshot.metrics.boardingMinutes - initial.boardingMinutes,
  };
}

function summarizeGains(gains: number[]): WaitEffect {
  gains.sort((a, b) => a - b);
  const middle = Math.floor(gains.length / 2);
  return {
    improved: gains.filter(value => value > 0).length,
    worsened: gains.filter(value => value < 0).length,
    medianGain: (gains[middle] + gains[Math.floor((gains.length - 1) / 2)]) / 2,
  };
}

function compareFutures(parameters: ServiceParameters, startMinute: number, endMinute: number,
  extraTransferMinute: number, doctorReinforcement: DoctorReinforcement): ComparisonState['simulatedFutures'] {
  const withoutSaturation = { reference: 0, variant: 0, reinforcement: 0 };
  const gains = {
    variant: { waitingMinutes: [] as number[], boardingMinutes: [] as number[] },
    reinforcement: { waitingMinutes: [] as number[], boardingMinutes: [] as number[] },
  };

  for (const arrivals of sampleFutureArrivals(startMinute, endMinute)) {
    const simulate = (options: Parameters<typeof createEngine>[1]) =>
      projectFuture(createEngine(parameters, { ...options, arrivals }), parameters.beds, startMinute, endMinute);
    const reference = simulate({});
    if (reference.threshold < 100) withoutSaturation.reference += 1;
    const variant = simulate({ extraTransferMinute });
    const reinforcement = simulate({ doctorReinforcement });
    for (const key of ['variant', 'reinforcement'] as const) {
      const result = key === 'variant' ? variant : reinforcement;
      if (result.threshold < 100) withoutSaturation[key] += 1;
      gains[key].waitingMinutes.push(reference.waitingMinutes - result.waitingMinutes);
      gains[key].boardingMinutes.push(reference.boardingMinutes - result.boardingMinutes);
    }
  }
  const summarize = (values: typeof gains.variant) => ({
    waitingMinutes: summarizeGains(values.waitingMinutes),
    boardingMinutes: summarizeGains(values.boardingMinutes),
  });
  return { count: futureCount, withoutSaturation, effects: {
    variant: summarize(gains.variant), reinforcement: summarize(gains.reinforcement),
  } };
}

function advanceEngine(track: SimulationTrack, minute: number) {
  const { snapshot, events } = track.engine.advanceTo(minute);
  track.snapshot = snapshot;
  for (const event of events) {
    if (event.type === 'occupancy-alert') track.alerts.unshift(event);
    else track.activity.unshift(event);
  }
  track.alerts.length = Math.min(track.alerts.length, alertHistoryLimit);
  track.activity.length = Math.min(track.activity.length, activityHistoryLimit);
}

function advanceTracks(run: Run, minute: number) {
  advanceEngine(run, minute);
  if (run.reference) advanceEngine(run.reference, minute);
}

function advanceRun(run: Run, simulatedMs: number) {
  if (run.status !== 'running') return;
  const limit = (run.replay?.endMinute ?? Infinity) * 60_000;
  run.elapsedMs = Math.min(run.elapsedMs + simulatedMs, limit);
  const target = Math.floor(run.elapsedMs / 60_000);

  if (target > run.snapshot.minute) advanceTracks(run, target);
  if (run.elapsedMs === limit) run.status = 'paused';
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
    const { id, status, elapsedMs, snapshot, alerts, activity, comparison, reference, transfersAtStart } = run;
    const { beds, doctors, transferInterval } = run.parameters;
    const { extraTransferMinute, doctorReinforcement } = run.replay?.branch ?? {};
    const reinforcementActive = doctorReinforcement && snapshot.minute >= doctorReinforcement.startMinute
      && snapshot.minute < doctorReinforcement.endMinute;
    const scheduledDoctors = snapshot.workflow?.doctorsOnDuty ?? doctors;
    const onDuty = Math.max(scheduledDoctors + Number(!!reinforcementActive), snapshot.doctorsAvailable + snapshot.beds.inConsultation);
    const regularTransfer = (Math.floor(snapshot.minute / transferInterval) + 1) * transferInterval;
    return {
      run: id, status, speed, elapsedSeconds: Math.floor(elapsedMs / 1_000), baselineHour,
      capacity: { beds, doctors: onDuty }, transferInterval, snapshot, alerts: [...alerts], activity: [...activity], forecast: forecastOccupancy(run), comparison,
      nextTransferMinute: extraTransferMinute !== undefined && extraTransferMinute > snapshot.minute
        ? Math.min(extraTransferMinute, regularTransfer) : regularTransfer,
      ...(run.replay && { replay: run.replay }),
      ...(reference && transfersAtStart !== undefined && { replayComparison: {
        reference: { snapshot: reference.snapshot, activity: [...reference.activity] },
        transfersAtStart,
      } }),
    };
  }

  function replayAt(elapsedMs: number, replay: NonNullable<Run['replay']>) {
    run = createRun(nextRunId++, demoServiceParameters, replay);
    run.status = 'paused';
    run.elapsedMs = elapsedMs;
    advanceEngine(run, Math.floor(elapsedMs / 60_000));
  }

  return {
    read(): SessionState {
      advanceClock();
      return state();
    },
    dispatch(command: SessionCommand): SessionState | undefined {
      advanceClock();
      switch (command.type) {
        case 'open-replay':
          if (run.status !== 'ready' && run.status !== 'stopped') return;
          replayAt(0, { endMinute: replayDayMinutes });
          break;
        case 'seek-replay':
          if (!run.replay || run.replay.branch || run.status === 'stopped' || command.run !== run.id
            || !Number.isInteger(command.minute) || command.minute < 0 || command.minute > replayDayMinutes) return;
          replayAt(command.minute * 60_000, { endMinute: replayDayMinutes });
          break;
        case 'step-replay':
          if (!run.replay || run.status !== 'paused' || command.run !== run.id || run.snapshot.minute >= run.replay.endMinute) return;
          run.elapsedMs = (run.snapshot.minute + 1) * 60_000;
          advanceTracks(run, run.snapshot.minute + 1);
          break;
        case 'play-decision': {
          if (!run.replay || run.replay.branch || run.status !== 'paused' || command.run !== run.id
            || command.minute !== run.snapshot.minute || command.minute >= run.replay.endMinute
            || !Number.isInteger(command.delay) || command.delay < 1 || command.delay >= comparisonHorizon) return;
          const checkpointMs = run.elapsedMs;
          const endMinute = Math.min(command.minute + comparisonHorizon, replayDayMinutes);
          const extraTransferMinute = command.minute + command.delay;
          const branch = { decision: command.decision, startMinute: command.minute,
            extraTransferMinute: command.decision === 'variant' ? extraTransferMinute : undefined,
            doctorReinforcement: command.decision === 'reinforcement'
              ? { startMinute: command.minute + 1, endMinute: command.minute + 1 + reinforcementDuration }
              : undefined,
          };
          if (branch.extraTransferMinute !== undefined && branch.extraTransferMinute > endMinute) return;
          // Keep the unmodified engine at the checkpoint, including triage, results and hospital occupancy.
          const reference = run;
          replayAt(checkpointMs, { endMinute, branch });
          run.reference = reference;
          run.transfersAtStart = reference.snapshot.metrics.transfers;
          run.checkpointMs = checkpointMs;
          break;
        }
        case 'rewind-decision':
          if (command.run !== run.id || run.checkpointMs === undefined || run.status === 'stopped') return;
          replayAt(run.checkpointMs, { endMinute: replayDayMinutes });
          break;
        case 'exercise': {
          if (run.status !== 'ready' && run.status !== 'stopped') return;
          const exercise = exercises.find(item => item.minute === command.minute);
          if (!exercise) return;
          run = createRun(nextRunId++, { ...demoServiceParameters, doctors: exercise.doctors });
          run.status = 'paused';
          run.elapsedMs = exercise.minute * 60_000;
          advanceEngine(run, exercise.minute);
          break;
        }
        case 'compare':
          if (run.replay || run.status !== 'paused' || run.id !== command.run || run.snapshot.minute !== command.minute
            || !Number.isInteger(command.delay) || command.delay < 1 || command.delay >= comparisonHorizon) return;
          run.comparison = compareDecisions(run, command.delay, command.decision);
          break;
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
          if (run.status !== 'paused' || run.snapshot.minute === run.replay?.endMinute) return;
          run.status = 'running';
          break;
        case 'stop':
          if (run.status !== 'running' && run.status !== 'paused') return;
          run.status = 'stopped';
          break;
        case 'launch-variant':
          if (run.replay || (run.status !== 'running' && run.status !== 'paused')) return;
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
