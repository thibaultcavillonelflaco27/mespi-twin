import { generatePatientArrivals, type ArrivalInterval } from './patient-arrivals.ts';
import { createSimulation, type Simulation, type SimulationSnapshot } from './simulation.ts';
import type {
  OccupancyAlert, PatientEvent, Scenario, ScenarioResult, SessionCommand, SessionState, SessionStatus, Speed,
} from './simulation-protocol.ts';

const capacity = { beds: 8, doctors: 6 };
const baselineHour = 8;
const demoSeed = 17;
const horizonMinute = 8 * 60;
const transferInterval = 35;
const alertHistoryLimit = 50;
const activityHistoryLimit = 36;

interface Run {
  id: number;
  status: SessionStatus;
  engine: Simulation;
  snapshot: SimulationSnapshot;
  elapsedMs: number;
  alerts: OccupancyAlert[];
  activity: PatientEvent[];
  result: ScenarioResult | null;
}

function demoArrivalInterval(minute: number): ArrivalInterval {
  const minuteOfDay = (baselineHour * 60 + minute) % (24 * 60);
  if (minuteOfDay >= 8 * 60 && minuteOfDay < 9 * 60 + 30) return [1, 8];
  if (minuteOfDay >= 9 * 60 + 30 && minuteOfDay < 18 * 60) return [5, 12];
  return [8, 15];
}

function* transferSlots(scenario: Scenario) {
  for (let minute = transferInterval; ; minute += transferInterval) {
    if (scenario === 'variant') yield minute - Math.ceil(transferInterval / 2);
    yield minute;
  }
}

function createRun(id: number, scenario: Scenario): Run {
  const engine = createSimulation({
    ...capacity,
    arrivals: generatePatientArrivals(demoSeed, demoArrivalInterval),
    transferSlots: transferSlots(scenario),
  });
  return {
    id, engine, snapshot: engine.getSnapshot(), status: 'ready', elapsedMs: 0,
    alerts: [], activity: [], result: null,
  };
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

  // Capture the exact horizon even if a clock update jumps across it.
  if (!run.result && target >= horizonMinute) {
    advanceEngine(run, horizonMinute);
    run.result = { ...run.snapshot.metrics };
  }
  if (target > run.snapshot.minute) advanceEngine(run, target);
}

export function createSession(now = () => performance.now()) {
  let nextRunId = 0;
  let reference = createRun(nextRunId++, 'reference');
  let variant: Run | undefined;
  let scenario: Scenario = 'reference';
  let speed: Speed = 60;
  let lastSample = now();

  function startRun(kind: Scenario) {
    const run = createRun(nextRunId++, kind);
    run.status = 'running';
    advanceEngine(run, 0);
    return run;
  }

  function selectedRun() {
    return scenario === 'variant' ? variant! : reference;
  }

  function advanceClock() {
    const sample = now();
    const simulatedMs = (sample - lastSample) * speed;
    advanceRun(reference, simulatedMs);
    if (variant) advanceRun(variant, simulatedMs);
    lastSample = sample;
  }

  function state(): SessionState {
    const { id, status, elapsedMs, snapshot, alerts, activity } = selectedRun();
    return {
      run: id, scenario, status, speed, elapsedSeconds: Math.floor(elapsedMs / 1_000), baselineHour,
      capacity, snapshot, alerts: [...alerts], activity: [...activity],
      comparison: {
        horizonMinute, transferInterval, hasVariant: variant !== undefined,
        reference: reference.result, variant: variant?.result ?? null,
      },
    };
  }

  return {
    read(): SessionState {
      advanceClock();
      return state();
    },
    dispatch(command: SessionCommand): SessionState | undefined {
      advanceClock();
      const run = selectedRun();
      switch (command.type) {
        case 'start':
          if (run.status !== 'ready' && run.status !== 'stopped') return;
          if (scenario === 'reference') {
            reference = startRun('reference');
            variant = undefined;
          } else {
            variant = startRun('variant');
          }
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
          if (!reference.result || variant) return;
          variant = startRun('variant');
          scenario = 'variant';
          break;
        case 'view-scenario':
          if (command.scenario === 'variant' && !variant) return;
          scenario = command.scenario;
          break;
        case 'speed':
          speed = command.speed;
          break;
      }
      return state();
    },
  };
}
