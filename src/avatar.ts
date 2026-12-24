import { explainState, isFollowUp, localIntent, normalizeMessage, waitingCount, type AvatarSubject, type Intent } from './avatar-replies.ts';
import type { AvatarExpression, AvatarState, ChatMessage, SessionState } from './simulation-protocol.ts';
import { teamRoles } from './simulation-protocol.ts';
import { formatTime } from './simulation-time.ts';
import { teamObservations } from './team-observations.ts';

export type IntentProvider = (question: string) => Promise<Intent | undefined>;
const alertSpacingMs = 15_000;
const forecastSpacingMs = 30_000;
const forecastGapMs = 4_000;
const forecastAlertMinimum = { 75: 15, 100: 5 };
const forecastRepeatIncrease = 10;

export function createAvatar(classify?: IntentProvider, now = () => performance.now()) {
  const conversationId = crypto.randomUUID();
  const messages: ChatMessage[] = [];
  let latestObservation: {
    run: number; lastAlert: number; blocked: boolean; saturationBriefed: boolean;
    announced: Partial<Record<75 | 100 | 'blocked', number>>;
    forecastAnnounced: Partial<Record<75 | 100, { count: number; wallTime: number }>>;
    recent?: { threshold: 75 | 100; until: number };
  } | undefined;
  let nextId = 0;
  let hasUserMessage = false;
  let pending = false;
  let speakingUntil = 0;
  let proposalRun: number | undefined;
  let topic: { run: number; intent: AvatarSubject } | undefined;

  function append(role: ChatMessage['role'], text: string, state: SessionState, minute = state.snapshot.minute,
    options: Pick<ChatMessage, 'alert' | 'forecast' | 'textOnly' | 'comparisonReady' | 'briefing' | 'automatic' | 'spokenText'> = {}) {
    messages.push({ id: ++nextId, role, text, run: state.run, minute, ...options });
    if (messages.length > 100) messages.shift();
  }

  function relayBriefing(state: SessionState, automatic = false) {
    const briefing = teamObservations(state);
    const text = briefing.map(item => `${teamRoles[item.role]}. ${item.text}`).join(' ');
    const time = formatTime(state.snapshot.minute * 60, state.baselineHour);
    const spokenText = automatic ? `Point d’équipe à ${time}. Les observations sont dans le fil.` : `Point d’équipe à ${time}. ${text}`;
    append('avatar', text, state, state.snapshot.minute, { briefing, automatic: automatic ? true : undefined, spokenText });
  }

  function observe(state: SessionState) {
    const observation = latestObservation?.run === state.run ? latestObservation
      : (latestObservation = { run: state.run, lastAlert: state.replay ? state.snapshot.minute : -1,
        blocked: false, saturationBriefed: !!state.replay && state.alerts.some(alert => alert.threshold === 100),
        announced: {}, forecastAnnounced: {} });
    const wallTime = now();
    const elapsedSince = (threshold: 75 | 100 | 'blocked') => wallTime - (observation.announced[threshold] ?? -Infinity);
    const fresh = state.alerts.filter(alert => alert.minute > observation.lastAlert);
    if (fresh.length) {
      observation.lastAlert = fresh[0].minute;
      const alert = fresh.find(item => item.threshold === 100) ?? fresh[0];
      observation.recent = { threshold: alert.threshold, until: wallTime + 2_000 };
      if (elapsedSince(alert.threshold) >= alertSpacingMs && (alert.threshold === 100 || elapsedSince(100) >= alertSpacingMs)) {
        const prefix = alert.threshold === 100 ? 'Saturation des lits.' : 'Seuil de 75 % atteint.';
        const time = formatTime(alert.minute * 60, state.baselineHour);
        append('avatar', `${prefix} À ${time}, ${alert.occupied} lits sur ${alert.capacity} sont occupés.`, state, alert.minute, { alert: alert.threshold });
        observation.announced[alert.threshold] = wallTime;
      }
    }
    const { beds, doctorsAvailable } = state.snapshot;
    if (!observation.saturationBriefed && (state.status === 'running' || state.status === 'paused')
      && state.alerts.some(alert => alert.threshold === 100)) {
      relayBriefing(state, true);
      observation.saturationBriefed = true;
    }
    const blocked = beds.available === 0 && beds.boarding > 0 && doctorsAvailable > 0 && waitingCount(state) > 0;
    if (blocked && !observation.blocked && elapsedSince('blocked') >= alertSpacingMs && elapsedSince(100) >= alertSpacingMs) {
      const time = formatTime(state.snapshot.minute * 60, state.baselineHour);
      append('avatar', `À ${time}, des patients attendent alors que des médecins sont libres. Les lits sont tous occupés, dont ${beds.boarding} par des patients qui attendent un transfert.`,
        state, state.snapshot.minute, { automatic: true });
      observation.announced.blocked = wallTime;
    }
    observation.blocked = blocked;

    if (state.status !== 'running' || !state.forecast) return;
    const forecast = state.forecast;
    const announced = observation.forecastAnnounced;
    const occupancy = 100 * (state.capacity.beds - beds.available) / state.capacity.beds;
    for (const threshold of [75, 100] as const) {
      const previous = announced[threshold];
      if (previous && (occupancy >= threshold || forecast.reaching[threshold] < forecastAlertMinimum[threshold])) previous.count = 0;
    }
    if (wallTime - Math.max(announced[75]?.wallTime ?? -Infinity, announced[100]?.wallTime ?? -Infinity) < forecastGapMs) return;
    const threshold = ([100, 75] as const).find(level => {
      const previous = announced[level];
      const count = forecast.reaching[level];
      return occupancy < level && count >= forecastAlertMinimum[level]
        && (!previous || (wallTime - previous.wallTime >= forecastSpacingMs
          && (previous.count === 0 || count - previous.count >= forecastRepeatIncrease)));
    });
    if (threshold === undefined) return;
    const count = forecast.reaching[threshold];
    const untilMinute = forecast.minute + forecast.horizonMinutes;
    const until = formatTime(untilMinute * 60, state.baselineHour);
    const risk = threshold === 100 ? 'atteignent la saturation des lits' : 'atteignent au moins 75 % d’occupation';
    const offer = !state.replay && proposalRun !== state.run && !state.comparison ? ` ${propose(state)}` : '';
    const spokenText = `Attention, ${count} futurs sur ${forecast.count} ${risk} d’ici ${until}.`;
    append('avatar', `${spokenText}${offer}`, state, state.snapshot.minute, { forecast: { threshold, untilMinute }, spokenText });
    announced[threshold] = { count, wallTime };
  }

  function expression(state: SessionState): AvatarExpression {
    if (!hasUserMessage) return 'accueil';
    if (pending) return 'observation';
    if (now() < speakingUntil) return 'parole';
    const recent = latestObservation?.recent;
    const activeAlert = recent && now() < recent.until ? recent.threshold : undefined;
    const occupied = state.capacity.beds - state.snapshot.beds.available;
    if (occupied === state.capacity.beds || activeAlert === 100) return 'saturation';
    if (occupied >= Math.ceil(state.capacity.beds * 0.75) || activeAlert === 75) return 'vigilance';
    return state.status === 'running' ? 'observation' : 'calme';
  }

  function propose(state: SessionState) {
    if (state.replay?.branch) return 'Reviens au point de départ de l’essai pour tester une autre décision sur le plan.';
    if (state.replay) return 'Mets la relecture en pause pour choisir une décision et suivre ses effets sur le plan.';
    if (state.status !== 'running' && state.status !== 'paused') return 'Démarre la simulation pour que je puisse te proposer une variante.';
    proposalRun = state.run;
    return 'On peut comparer, sur plusieurs futurs simulés, un créneau de transfert dès la minute suivante et un médecin de renfort pendant 30 minutes. Choisis « Lancer le test » ou écris « Lance le comparatif ».';
  }

  function confirm(state: SessionState, launch: (referenceRun: number) => SessionState | undefined) {
    if (state.replay) return { text: propose(state) };
    if (proposalRun !== state.run) return { text: state.comparison
      ? 'Le dernier résultat est dans le comparatif. Demande-moi une nouvelle variante pour refaire le test.'
      : 'Demande-moi de proposer une variante pour cette simulation.' };
    const result = launch(state.run)?.comparison;
    if (!result) return { text: 'Le test est disponible pendant la simulation ou en pause.' };
    proposalRun = undefined;
    const start = formatTime(result.startMinute * 60, state.baselineHour);
    const end = formatTime(result.endMinute * 60, state.baselineHour);
    return { text: `Le comparatif est prêt pour la période de ${start} à ${end}. Tu peux comparer le fonctionnement habituel, le transfert supplémentaire et le renfort médical.`, comparisonReady: true as const };
  }

  return {
    get pending() { return pending; },
    speechText(conversation: string, id: number) {
      if (conversation !== conversationId) return;
      const message = messages.find(item => item.id === id && item.role === 'avatar' && !item.textOnly);
      return message?.spokenText ?? message?.text;
    },
    read(state: SessionState): AvatarState {
      observe(state);
      const proposalAvailable = proposalRun === state.run && (state.status === 'running' || state.status === 'paused');
      return { conversationId, expression: expression(state), messages: [...messages], pending, proposalAvailable };
    },
    async submit(question: string, state: SessionState, launch: (referenceRun: number) => SessionState | undefined) {
      if (pending) return;
      observe(state);
      pending = true;
      hasUserMessage = true;
      append('user', question, state);
      try {
        const normalized = normalizeMessage(question);
        if (/\b(point (?:d |avec l )?equipe|observations? (?:de l |d )equipe|point de coordination)\b/.test(normalized)) {
          if (state.status === 'ready') append('avatar', 'Démarre la simulation pour obtenir les observations de l’équipe.', state);
          else relayBriefing(state);
          speakingUntil = now() + 2_000;
          return;
        }
        let reply: string;
        let textOnly = false;
        let spokenText: string | undefined;
        let comparisonReady: true | undefined;
        if (/^(lance|lancer) (?:la variante|le comparatif)( s il te plait)?$/.test(normalized)) {
          const confirmation = confirm(state, launch);
          reply = confirmation.text;
          comparisonReady = confirmation.comparisonReady;
        } else {
          let intent = localIntent(normalized);
          if (intent === 'unknown' && isFollowUp(normalized)) {
            intent = topic?.run === state.run ? topic.intent : 'situation';
          }
          if (intent === 'unknown' && classify) {
            try { intent = await classify(question) ?? 'unknown'; } catch { /* Local replies remain available. */ }
          }
          if (intent !== 'unknown' && intent !== 'proposal') topic = { run: state.run, intent };
          textOnly = intent === 'unknown';
          reply = intent === 'proposal' ? propose(state) : explainState(intent, state);
          if (!textOnly && intent !== 'proposal' && intent !== 'comparison' && state.status === 'running') {
            spokenText = `À ${formatTime(state.snapshot.minute * 60, state.baselineHour)}. ${reply}`;
          }
        }
        append('avatar', reply, state, state.snapshot.minute, { textOnly: textOnly ? true : undefined, comparisonReady, spokenText });
        if (!textOnly) speakingUntil = now() + 2_000;
      } finally {
        pending = false;
      }
    },
  };
}
