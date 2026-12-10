import type { AvatarState, SessionStatus } from '../simulation-protocol.ts';

type VoiceExpression = 'parole' | 'vigilance' | 'saturation';
export interface VoiceMessage { text: string; id: number; conversationId: string }
type Clip = VoiceMessage & { expression: VoiceExpression; alert?: 75 | 100; expiresAt?: number };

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
  let lastMessageId = 0;
  let active: { stop: () => void } | undefined;
  let queue: Clip[] = [];

  function update(next: VoiceState) {
    state = next;
    onChange(state);
  }

  function clearAudio() {
    const previous = active;
    active = undefined;
    queue.length = 0;
    previous?.stop();
  }

  function interrupt() {
    clearAudio();
    if (state.expression) update({ ...state, expression: null });
  }

  function playNext() {
    if (!state.enabled || !activated || active) return;
    let clip = queue.shift();
    while (clip?.expiresAt !== undefined && clip.expiresAt <= now()) clip = queue.shift();
    if (!clip) return;
    play(clip);
  }

  function play(clip: Clip) {
    const playback = { stop: () => {} };
    active = playback;
    playback.stop = output.play(clip, {
      start() {
        if (active === playback) update({ ...state, expression: clip.expression });
      },
      finish(error) {
        if (active !== playback) return;
        active = undefined;
        if (error) {
          if (error.waitForGesture) {
            activated = false;
            queue.unshift(clip);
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
    sync(avatar: AvatarState, status: SessionStatus) {
      const simulationHalted = status !== sessionStatus && (status === 'paused' || status === 'stopped');
      sessionStatus = status;
      if (avatar.conversationId !== conversationId || simulationHalted) {
        conversationId = avatar.conversationId;
        lastMessageId = avatar.messages.at(-1)?.id ?? 0;
        interrupt();
        return;
      }
      for (const message of avatar.messages) {
        if (message.id <= lastMessageId) continue;
        lastMessageId = message.id;
        if (!state.enabled || message.role !== 'avatar' || message.textOnly) continue;
        const spoken = { text: message.text, id: message.id, conversationId: avatar.conversationId };
        if (message.alert) {
          if (status !== 'running') continue;
          const threshold = message.alert;
          const wallTime = now();
          if (queue.some(clip => clip.alert === 100 && threshold === 75 && (clip.expiresAt ?? 0) > wallTime)) continue;
          queue = queue.filter(clip => !clip.alert);
          queue.push({ ...spoken, alert: threshold, expression: threshold === 100 ? 'saturation' : 'vigilance', expiresAt: wallTime + 10_000 });
        } else {
          queue.push({ ...spoken, expression: 'parole' });
        }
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
