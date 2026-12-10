import type { AvatarState } from '../simulation-protocol.ts';

type VoiceExpression = 'parole' | 'vigilance' | 'saturation';
type Clip = { text: string; expression?: VoiceExpression };

export interface VoiceOutput {
  play(text: string, events: { start(): void; finish(error?: string): void }): () => void;
}

export interface VoiceState {
  enabled: boolean;
  expression: VoiceExpression | null;
  error?: string;
}

export function createAvatarVoice(output: VoiceOutput, onChange: (state: VoiceState) => void) {
  let state: VoiceState = { enabled: false, expression: null };
  let conversationId: string | undefined;
  let lastMessageId = 0;
  let active: { stop: () => void } | undefined;
  const queue: Clip[] = [];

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

  function playNext() {
    if (!state.enabled || active) return;
    const clip = queue.shift();
    if (!clip) return;
    const playback = { stop: () => {} };
    active = playback;
    playback.stop = output.play(clip.text, {
      start() {
        if (active === playback) update({ ...state, expression: clip.expression ?? null });
      },
      finish(error) {
        if (active !== playback) return;
        active = undefined;
        if (error) {
          clearAudio();
          update({ enabled: false, expression: null, error });
          return;
        }
        update({ ...state, expression: null });
        playNext();
      },
    });
  }

  return {
    sync(avatar: AvatarState) {
      if (avatar.conversationId !== conversationId) {
        conversationId = avatar.conversationId;
        lastMessageId = avatar.messages.at(-1)?.id ?? 0;
        clearAudio();
        if (state.expression) update({ ...state, expression: null });
        return;
      }
      for (const message of avatar.messages) {
        if (message.id <= lastMessageId) continue;
        lastMessageId = message.id;
        if (state.enabled && message.role === 'avatar') {
          const expression = message.alert === 100 ? 'saturation' : message.alert === 75 ? 'vigilance' : 'parole';
          queue.push({ text: message.text, expression });
        }
      }
      playNext();
    },
    enable() {
      if (state.enabled) return;
      update({ enabled: true, expression: null });
      queue.push({ text: 'Voix activée.' });
      playNext();
    },
    mute() {
      clearAudio();
      update({ enabled: false, expression: null });
    },
  };
}
