import { generatePatientArrivals, type ArrivalInterval } from './patient-arrivals.ts';
import { createSimulation } from './simulation.ts';
import type { OccupancyAlert, PatientEvent, SessionCommand, SessionState, SessionStatus, Speed } from './simulation-protocol.ts';

const capacity = { beds: 8, doctors: 6 };
const baselineHour = 8;
const demoSeed = 17;
const alertHistoryLimit = 50;
const activityHistoryLimit = 36;

function demoArrivalInterval(minute: number): ArrivalInterval {
  const minuteOfDay = (baselineHour * 60 + minute) % (24 * 60);
  if (minuteOfDay >= 8 * 60 && minuteOfDay < 9 * 60 + 30) return [1, 8];
  if (minuteOfDay >= 9 * 60 + 30 && minuteOfDay < 18 * 60) return [5, 12];
  return [8, 15];
}

function* transferSlots() {
  for (let minute = 35; ; minute += 35) yield minute;
}

function newSimulation() {
  return createSimulation({
    ...capacity,
    arrivals: generatePatientArrivals(demoSeed, demoArrivalInterval),
    transferSlots: transferSlots(),
  });
}

export function createSession(now = () => performance.now()) {
  let engine = newSimulation();
  let snapshot = engine.getSnapshot();
  let alerts: OccupancyAlert[] = [];
  let activity: PatientEvent[] = [];
  let run = 0;
  let status: SessionStatus = 'ready';
  let speed: Speed = 60;
  let simulationMs = 0;
  let lastSample = now();

  function advanceEngine() {
    const result = engine.advanceTo(Math.floor(simulationMs / 60_000));
    snapshot = result.snapshot;
    for (const event of result.events) {
      if (event.type === 'occupancy-alert') alerts.unshift(event);
      else activity.unshift(event);
    }
    alerts.length = Math.min(alerts.length, alertHistoryLimit);
    activity.length = Math.min(activity.length, activityHistoryLimit);
  }

  function advanceClock() {
    const sample = now();
    if (status === 'running') {
      simulationMs += (sample - lastSample) * speed;
      if (Math.floor(simulationMs / 60_000) > snapshot.minute) advanceEngine();
    }
    lastSample = sample;
  }

  function state(): SessionState {
    return {
      run, status, speed, elapsedSeconds: Math.floor(simulationMs / 1_000), baselineHour,
      capacity, snapshot, alerts: [...alerts], activity: [...activity],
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
          if (status !== 'ready' && status !== 'stopped') return;
          engine = newSimulation();
          run += 1;
          simulationMs = 0;
          alerts = [];
          activity = [];
          status = 'running';
          advanceEngine();
          break;
        case 'pause':
          if (status !== 'running') return;
          status = 'paused';
          break;
        case 'resume':
          if (status !== 'paused') return;
          status = 'running';
          break;
        case 'stop':
          if (status !== 'running' && status !== 'paused') return;
          status = 'stopped';
          break;
        case 'speed':
          speed = command.speed;
          break;
      }
      return state();
    },
  };
}
