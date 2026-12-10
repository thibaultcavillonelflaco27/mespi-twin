import { explainState, isFollowUp, localIntent, normalizeMessage, waitingCount, type Intent } from './avatar-replies.ts';
import type { AvatarExpression, AvatarState, ChatMessage, Scenario, SessionState } from './simulation-protocol.ts';
import { formatTime } from './simulation-time.ts';

export type IntentProvider = (question: string) => Promise<Intent | undefined>;

export function createAvatar(classify?: IntentProvider, now = () => performance.now()) {
  const conversationId = crypto.randomUUID();
  const messages: ChatMessage[] = [];
  const observations = new Map<Scenario, {
    run: number; lastAlert: number; blocked: boolean; recent?: { threshold: 75 | 100; until: number };
  }>();
  let nextId = 0;
  let hasUserMessage = false;
  let pending = false;
  let speakingUntil = 0;
  let proposalRun: number | undefined;
  let topic: { run: number; intent: Intent } | undefined;

  function append(role: ChatMessage['role'], text: string, state: SessionState, minute = state.snapshot.minute, alert?: 75 | 100) {
    messages.push({ id: ++nextId, role, text, scenario: state.scenario, minute, alert });
    if (messages.length > 100) messages.shift();
  }

  function observe(state: SessionState) {
    let observation = observations.get(state.scenario);
    if (observation?.run !== state.run) {
      observation = { run: state.run, lastAlert: -1, blocked: false };
      observations.set(state.scenario, observation);
    }
    for (const alert of [...state.alerts].reverse()) {
      if (alert.minute <= observation.lastAlert) continue;
      const prefix = alert.threshold === 100 ? 'Saturation des lits.' : 'Seuil de 75 % atteint.';
      const time = formatTime(alert.minute * 60, state.baselineHour);
      append('avatar', `${prefix} À ${time}, ${alert.occupied} lits sur ${alert.capacity} sont occupés.`, state, alert.minute, alert.threshold);
      observation.lastAlert = alert.minute;
      observation.recent = { threshold: alert.threshold, until: now() + 2_000 };
    }
    const { beds, doctorsAvailable } = state.snapshot;
    const blocked = beds.available === 0 && beds.boarding > 0 && doctorsAvailable > 0 && waitingCount(state) > 0;
    if (blocked && !observation.blocked) {
      append('avatar', `La file attend alors que des médecins sont libres. Les lits sont tous occupés, dont ${beds.boarding} par des patients qui attendent un transfert.`, state);
    }
    observation.blocked = blocked;
  }

  function expression(state: SessionState): AvatarExpression {
    if (!hasUserMessage) return 'accueil';
    if (pending) return 'observation';
    if (now() < speakingUntil) return 'parole';
    const recent = observations.get(state.scenario)?.recent;
    const activeAlert = recent && now() < recent.until ? recent.threshold : undefined;
    const occupied = state.capacity.beds - state.snapshot.beds.available;
    if (occupied === state.capacity.beds || activeAlert === 100) return 'saturation';
    if (occupied >= Math.ceil(state.capacity.beds * 0.75) || activeAlert === 75) return 'vigilance';
    return state.status === 'running' ? 'observation' : 'calme';
  }

  function propose(state: SessionState) {
    if (state.comparison.hasVariant) return 'La variante a déjà été lancée. Tu peux consulter son plan ou me demander ce que montre le comparatif.';
    if (state.status === 'ready') return 'Démarre la simulation de référence, puis je pourrai te proposer une variante.';
    proposalRun = state.run;
    const horizon = formatTime(state.comparison.horizonMinute * 60, state.baselineHour);
    return `Je te propose d’ajouter un créneau de transfert à mi-intervalle des créneaux existants et de conserver les mêmes arrivées. ${state.comparison.reference ? 'Écris' : `Quand la référence atteint ${horizon}, écris`} « Lance la variante » pour la lancer.`;
  }

  function confirm(state: SessionState, launch: (referenceRun: number) => SessionState | undefined) {
    if (state.comparison.hasVariant) return 'La variante est déjà lancée. Tu retrouveras ses résultats dans le comparatif.';
    if (state.scenario !== 'reference' || proposalRun !== state.run) return 'Demande-moi de proposer une variante pour cette simulation.';
    if (!state.comparison.reference) {
      const horizon = formatTime(state.comparison.horizonMinute * 60, state.baselineHour);
      return `La référence doit d’abord atteindre ${horizon}. Tu pourras ensuite confirmer la proposition.`;
    }
    if (!launch(state.run)) return 'La situation a changé entre-temps. Demande-moi une nouvelle proposition.';
    proposalRun = undefined;
    return 'La variante est lancée. Elle repart à 08:00 avec les mêmes arrivées et davantage de créneaux de transfert.';
  }

  return {
    get pending() { return pending; },
    read(state: SessionState): AvatarState {
      observe(state);
      return { conversationId, expression: expression(state), messages: [...messages], pending };
    },
    async submit(question: string, state: SessionState, launch: (referenceRun: number) => SessionState | undefined) {
      if (pending) return;
      observe(state);
      pending = true;
      hasUserMessage = true;
      append('user', question, state);
      try {
        const normalized = normalizeMessage(question);
        let reply: string;
        if (/^(lance|lancer) la variante( s il te plait)?$/.test(normalized)) {
          reply = confirm(state, launch);
        } else {
          let intent = localIntent(normalized);
          if (intent === 'unknown' && isFollowUp(normalized)) {
            intent = topic?.run === state.run ? topic.intent : 'situation';
          }
          if (intent === 'unknown' && classify) {
            try { intent = await classify(question) ?? 'unknown'; } catch { /* Local replies remain available. */ }
          }
          if (intent !== 'unknown' && intent !== 'proposal') topic = { run: state.run, intent };
          reply = intent === 'proposal' ? propose(state) : explainState(intent, state);
        }
        append('avatar', reply, state);
        speakingUntil = now() + 2_000;
      } finally {
        pending = false;
      }
    },
  };
}
