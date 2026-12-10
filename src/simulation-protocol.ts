import type { SimulationEvent, SimulationSnapshot } from './simulation.ts';

export const speeds = [1, 30, 60, 120, 240, 1_920] as const;
export type Speed = (typeof speeds)[number];
export type SessionStatus = 'ready' | 'running' | 'paused' | 'stopped';
export type Scenario = 'reference' | 'variant';
export type SessionCommand =
  | { type: 'start' | 'pause' | 'resume' | 'stop' | 'launch-variant' }
  | { type: 'speed'; speed: Speed }
  | { type: 'view-scenario'; scenario: Scenario };
export type OccupancyAlert = Extract<SimulationEvent, { type: 'occupancy-alert' }>;
export type PatientEvent = Exclude<SimulationEvent, OccupancyAlert>;
export type ScenarioResult = SimulationSnapshot['metrics'];

export interface ComparisonState {
  horizonMinute: number;
  transferInterval: number;
  hasVariant: boolean;
  reference: ScenarioResult | null;
  variant: ScenarioResult | null;
}

export interface SessionState {
  run: number;
  scenario: Scenario;
  status: SessionStatus;
  speed: Speed;
  elapsedSeconds: number;
  baselineHour: number;
  capacity: { beds: number; doctors: number };
  snapshot: SimulationSnapshot;
  alerts: OccupancyAlert[];
  activity: PatientEvent[];
  comparison: ComparisonState;
}
