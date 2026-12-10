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

export type AvatarExpression = 'accueil' | 'calme' | 'observation' | 'parole' | 'vigilance' | 'saturation';

export interface ChatMessage {
  id: number;
  role: 'user' | 'avatar';
  text: string;
  scenario: Scenario;
  minute: number;
  alert?: 75 | 100;
  textOnly?: true;
}

export interface AvatarState {
  conversationId: string;
  expression: AvatarExpression;
  messages: ChatMessage[];
  pending: boolean;
}

export interface DashboardState extends SessionState {
  avatar: AvatarState;
}
