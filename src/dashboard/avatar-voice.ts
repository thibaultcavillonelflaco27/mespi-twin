import type { AvatarState, ChatMessage, SessionStatus } from '../simulation-protocol.ts';

type VoiceExpression = 'parole' | 'vigilance' | 'saturation';
export interface VoiceMessage { text: string; id: number; conversationId: string }
type SimulationClock = { minute: number; run: number; occupancy: number };
type Clip = VoiceMessage & {
  expression: VoiceExpression; run: number; minute: number; alert?: 75 | 100; expiresAt?: number; forecast?: ChatMessage['forecast'];
};

const noticeLifetimeMs = 8_000;
const noticeLifetimeMinutes = 6;

function noticePriority(clip: Clip) {
  if (clip.alert) return clip.alert === 100 ? 5 : 4;
  if (clip.forecast) return clip.forecast.threshold === 100 ? 3 : 2;
  return 1;
}

function takesNoticePriority(candidate: Clip, current: Clip) {
  const difference = noticePriority(candidate) - noticePriority(current);
  return difference > 0 || (difference === 0 && candidate.id > current.id);
}

export interface VoiceFailure { message: string; waitForGesture?: boolean }

export interface VoiceOutput {
  play(message: VoiceMessage, events: { start(): void; finish(error?: VoiceFailure): void }): () => void;
}

export interface VoiceState {
  enabled: boolean;
  expression: VoiceExpression | null;
  error?: string;
}

export function createAvatarVoice(output: VoiceOutput, onChange: (state: VoiceState) => void, now = () => performance.now()) {
  let state: VoiceState = { enabled: true, expression: null };
  let activated = false;
  let conversationId: string | undefined;
  let sessionStatus: SessionStatus | undefined;
  let current: SimulationClock = { minute: 0, run: 0, occupancy: 0 };
  let lastMessageId = 0;
  let latestUserId = 0;
  let active: { clip: Clip; started: boolean; stop: () => void } | undefined;
  let pendingReply: Clip | undefined;
  let pendingNotice: Clip | undefined;

  function update(next: VoiceState) {
    state = next;
    onChange(state);
  }

  function stopActive() {
    const previous = active;
    active = undefined;
    previous?.stop();
  }

  function clearAudio() {
    pendingReply = undefined;
    pendingNotice = undefined;
    stopActive();
  }

  function interrupt() {
    clearAudio();
    if (state.expression) update({ ...state, expression: null });
  }

  function isStale(clip: Clip) {
    if (clip.run !== current.run) return true;
    if (clip.expiresAt === undefined) return clip.id < latestUserId;
    if (clip.expiresAt <= now() || current.minute - clip.minute > noticeLifetimeMinutes) return true;
    if (clip.alert) return current.occupancy < clip.alert;
    const forecast = clip.forecast;
    return !!forecast && (forecast.untilMinute <= current.minute || current.occupancy >= forecast.threshold);
  }

  function enqueue(clip: Clip) {
    if (isStale(clip)) return;
    if (clip.expiresAt === undefined) {
      if (!pendingReply || pendingReply.id < clip.id) pendingReply = clip;
    } else if (!pendingNotice || isStale(pendingNotice) || takesNoticePriority(clip, pendingNotice)) {
      pendingNotice = clip;
    }
  }

  function playNext() {
    if (!state.enabled || !activated || active) return;
    if (pendingReply && isStale(pendingReply)) pendingReply = undefined;
    if (pendingNotice && isStale(pendingNotice)) pendingNotice = undefined;
    if (pendingReply) {
      const clip = pendingReply;
      pendingReply = undefined;
      play(clip);
    } else if (pendingNotice) {
      const clip = pendingNotice;
      pendingNotice = undefined;
      play(clip);
    }
  }

  function play(clip: Clip) {
    const playback = { clip, started: false, stop: () => {} };
    active = playback;
    playback.stop = output.play(clip, {
      start() {
        if (active !== playback) return;
        playback.started = true;
        update({ ...state, expression: clip.expression });
      },
      finish(error) {
        if (active !== playback) return;
        active = undefined;
        if (error) {
          if (error.waitForGesture) {
            activated = false;
            enqueue(clip);
            update({ enabled: true, expression: null, error: error.message });
            return;
          }
          clearAudio();
          update({ enabled: false, expression: null, error: error.message });
          return;
        }
        update({ ...state, expression: null });
        playNext();
      },
    });
  }

  return {
    sync(avatar: AvatarState, status: SessionStatus, clock: SimulationClock) {
      const simulationHalted = status !== sessionStatus && (status === 'paused' || status === 'stopped');
      const runChanged = clock.run !== current.run;
      sessionStatus = status;
      current = clock;
      if (avatar.conversationId !== conversationId || simulationHalted) {
        conversationId = avatar.conversationId;
        lastMessageId = avatar.messages.at(-1)?.id ?? 0;
        latestUserId = 0;
        interrupt();
        return;
      }
      if (runChanged) {
        latestUserId = 0;
        interrupt();
      }
      for (const message of avatar.messages) {
        if (message.id <= lastMessageId) continue;
        lastMessageId = message.id;
        if (message.run !== clock.run) continue;
        if (message.role === 'user') latestUserId = message.id;
        if (!state.enabled || message.role !== 'avatar' || message.textOnly) continue;
        const automatic = message.alert || message.forecast || message.automatic;
        if (automatic && status !== 'running') continue;
        enqueue({ text: message.spokenText ?? message.text, id: message.id, conversationId: avatar.conversationId,
          run: message.run, minute: message.minute, alert: message.alert,
          forecast: message.forecast,
          expression: message.alert === 100 ? 'saturation' : message.alert || message.forecast ? 'vigilance' : 'parole',
          expiresAt: automatic ? now() + noticeLifetimeMs : undefined,
        });
      }
      if (active && !active.started) {
        const clip = active.clip;
        const priorityNotice = pendingNotice && !isStale(pendingNotice) && takesNoticePriority(pendingNotice, clip);
        if (isStale(clip) || (clip.expiresAt !== undefined && (pendingReply || priorityNotice))) stopActive();
      }
      playNext();
    },
    interrupt,
    enable() {
      if (state.enabled) return;
      update({ enabled: true, expression: null });
    },
    activate() {
      if (activated) return;
      activated = true;
      if (state.enabled && state.error) update({ enabled: true, expression: null });
      playNext();
    },
    mute() {
      clearAudio();
      update({ enabled: false, expression: null });
    },
  };
}
