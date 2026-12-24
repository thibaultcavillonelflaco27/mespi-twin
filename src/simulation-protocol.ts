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

export const exercises = [
  { minute: 12, doctors: 2, label: 'Deux patients attendent' },
  { minute: 66, doctors: 6, label: 'Tous les lits occupés' },
  { minute: 271, doctors: 6, label: 'Sept transferts en attente' },
] as const;

export const decisions = ['reference', 'variant', 'reinforcement'] as const;
export type Decision = typeof decisions[number];
export const decisionLabels: Record<Decision, string> = {
  reference: 'Garder l’organisation actuelle',
  variant: 'Obtenir un transfert',
  reinforcement: 'Ajouter un médecin',
};
export const replayDayMinutes = 24 * 60;
export type Intervention = Exclude<Decision, 'reference'>;
export type WaitMetric = 'waitingMinutes' | 'boardingMinutes';
export interface WaitEffect { improved: number; worsened: number; medianGain: number }

export type SessionCommand =
  | { type: 'exercise'; minute: number }
  | { type: 'compare'; run: number; minute: number; decision: Decision; delay: number }
  | { type: 'play-decision'; run: number; minute: number; decision: Decision; delay: number }
  | { type: 'open-replay' }
  | { type: 'seek-replay'; run: number; minute: number }
  | { type: 'step-replay' | 'rewind-decision'; run: number }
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
export const patientEventLabels: Record<PatientEvent['type'], string> = {
  arrival: 'Arrivée au tri',
  'triage-start': 'Début du tri',
  'triage-end': 'Fin du tri',
  redirect: 'Réorientation',
  'consultation-start': 'Début de consultation',
  'results-wait': 'Attente des résultats',
  'results-ready': 'Résultats disponibles',
  'results-review': 'Lecture des résultats',
  admission: 'Attente de transfert',
  discharge: 'Sortie du service',
  transfer: 'Transfert en hospitalisation',
};
export type ScenarioResult = SimulationSnapshot['metrics'] & { saturatedMinutes: number };

export interface ComparisonState {
  startMinute: number;
  endMinute: number;
  extraTransferMinute: number;
  reference: ScenarioResult;
  variant: ScenarioResult;
  reinforcement: ScenarioResult;
  doctorReinforcement: DoctorReinforcement;
  decision?: Decision;
  focus: WaitMetric;
  context: string;
  simulatedFutures: {
    count: number;
    withoutSaturation: Record<Decision, number>;
    effects: Record<Intervention, Record<WaitMetric, WaitEffect>>;
  };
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
  replay?: {
    endMinute: number;
    branch?: {
      decision: Decision;
      startMinute: number;
      extraTransferMinute?: number;
      doctorReinforcement?: DoctorReinforcement;
    };
  };
  replayComparison?: {
    reference: { snapshot: SimulationSnapshot; activity: PatientEvent[] };
    transfersAtStart: number;
  };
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
  automatic?: true;
  spokenText?: string;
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
