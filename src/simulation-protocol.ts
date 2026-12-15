import type { SimulationEvent, SimulationSnapshot } from './simulation.ts';

export const speeds = [1, 30, 60, 120, 240, 1_920] as const;
export type Speed = (typeof speeds)[number];
export type SessionStatus = 'ready' | 'running' | 'paused' | 'stopped';
export type SessionCommand =
  | { type: 'start' | 'pause' | 'resume' | 'stop' | 'launch-variant' }
  | { type: 'speed'; speed: Speed };
export type OccupancyAlert = Extract<SimulationEvent, { type: 'occupancy-alert' }>;
export type OccupancyForecast = Pick<OccupancyAlert, 'minute' | 'threshold' | 'occupied'>;
export type PatientEvent = Exclude<SimulationEvent, OccupancyAlert>;
export type ScenarioResult = SimulationSnapshot['metrics'] & { saturatedMinutes: number };

export interface ComparisonState {
  startMinute: number;
  endMinute: number;
  extraTransferMinute: number;
  reference: ScenarioResult;
  variant: ScenarioResult;
}

export interface SessionState {
  run: number;
  status: SessionStatus;
  speed: Speed;
  elapsedSeconds: number;
  baselineHour: number;
  capacity: { beds: number; doctors: number };
  snapshot: SimulationSnapshot;
  alerts: OccupancyAlert[];
  forecast: { horizonMinutes: number; crossings: OccupancyForecast[] };
  activity: PatientEvent[];
  nextTransferMinute: number;
  comparison: ComparisonState | null;
}

export type AvatarExpression = 'accueil' | 'calme' | 'observation' | 'parole' | 'vigilance' | 'saturation';

export const teamRoles = {
  intake: 'Infirmier d’accueil et d’orientation',
  physician: 'Médecin urgentiste',
  beds: 'Gestionnaire des lits',
} as const;

export interface TeamObservation {
  role: keyof typeof teamRoles;
  text: string;
}

export interface ChatMessage {
  id: number;
  role: 'user' | 'avatar';
  text: string;
  run: number;
  minute: number;
  alert?: 75 | 100;
  forecast?: OccupancyForecast;
  briefing?: TeamObservation[];
  comparisonReady?: true;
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
