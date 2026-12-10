import type { SimulationEvent, SimulationSnapshot } from './simulation.ts';

export const speeds = [1, 30, 60, 120, 240] as const;
export type Speed = (typeof speeds)[number];
export type SessionStatus = 'ready' | 'running' | 'paused' | 'stopped';
export type SessionCommand = { type: 'start' | 'pause' | 'resume' | 'stop' } | { type: 'speed'; speed: Speed };
export type OccupancyAlert = Extract<SimulationEvent, { type: 'occupancy-alert' }>;
export type PatientEvent = Exclude<SimulationEvent, OccupancyAlert>;

export interface SessionState {
  run: number;
  status: SessionStatus;
  speed: Speed;
  elapsedSeconds: number;
  baselineHour: number;
  capacity: { beds: number; doctors: number };
  snapshot: SimulationSnapshot;
  alerts: OccupancyAlert[];
  activity: PatientEvent[];
}
