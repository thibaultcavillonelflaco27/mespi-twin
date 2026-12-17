import type { DoctorReinforcement, SimulationEvent, SimulationSnapshot } from './simulation.ts';

export const speeds = [1, 30, 60, 120, 240, 1_920] as const;
export type Speed = (typeof speeds)[number];
export type SessionStatus = 'ready' | 'running' | 'paused' | 'stopped';
export interface ServiceParameters { beds: number; doctors: number; transferInterval: number }
export const demoServiceParameters: Readonly<ServiceParameters> = { beds: 8, doctors: 6, transferInterval: 35 };
export const serviceParameterMaximums: ServiceParameters = { beds: 64, doctors: 64, transferInterval: 240 };

export function isServiceParameters(value: unknown): value is ServiceParameters {
  if (typeof value !== 'object' || value === null) return false;
  return Object.entries(serviceParameterMaximums).every(([key, maximum]) => {
    const number = (value as Record<string, unknown>)[key];
    return typeof number === 'number' && Number.isInteger(number) && number >= 1 && number <= maximum;
  });
}

export type SessionCommand =
  | { type: 'start'; parameters?: ServiceParameters }
  | { type: 'pause' | 'resume' | 'stop' | 'launch-variant' }
  | { type: 'speed'; speed: Speed };
export type OccupancyAlert = Extract<SimulationEvent, { type: 'occupancy-alert' }>;
export interface OccupancyForecast {
  minute: number;
  horizonMinutes: number;
  count: number;
  reaching: Record<75 | 100, number>;
}
export type PatientEvent = Exclude<SimulationEvent, OccupancyAlert>;
export type ScenarioResult = SimulationSnapshot['metrics'] & { saturatedMinutes: number };

export interface ComparisonState {
  startMinute: number;
  endMinute: number;
  extraTransferMinute: number;
  reference: ScenarioResult;
  variant: ScenarioResult;
  reinforcement: ScenarioResult;
  doctorReinforcement: DoctorReinforcement;
  simulatedFutures: { count: number; withoutSaturation: Record<'reference' | 'variant' | 'reinforcement', number> };
}

export interface SessionState {
  run: number;
  status: SessionStatus;
  speed: Speed;
  elapsedSeconds: number;
  baselineHour: number;
  capacity: { beds: number; doctors: number };
  transferInterval: number;
  snapshot: SimulationSnapshot;
  alerts: OccupancyAlert[];
  forecast: OccupancyForecast | null;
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
  forecast?: { threshold: 75 | 100; untilMinute: number };
  briefing?: TeamObservation[];
  comparisonReady?: true;
  textOnly?: true;
}

export interface AvatarState {
  conversationId: string;
  expression: AvatarExpression;
  messages: ChatMessage[];
  pending: boolean;
  proposalAvailable: boolean;
}

export interface DashboardState extends SessionState {
  avatar: AvatarState;
}
