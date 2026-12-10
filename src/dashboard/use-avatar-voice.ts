import { useEffect, useState } from 'react';
import type { AvatarState } from '../simulation-protocol.ts';
import { createAvatarVoice, type VoiceState } from './avatar-voice.ts';
import { browserSpeech } from './browser-speech.ts';

export function useAvatarVoice(avatar: AvatarState | undefined) {
  const [state, setState] = useState<VoiceState>({ enabled: false, expression: null });
  const [player] = useState(() => {
    const output = browserSpeech();
    return output ? createAvatarVoice(output, setState) : undefined;
  });

  useEffect(() => {
    if (avatar) player?.sync(avatar);
  }, [avatar, player]);

  useEffect(() => () => player?.mute(), [player]);

  return {
    ...state, supported: player !== undefined,
    toggle() {
      if (state.enabled) player?.mute();
      else player?.enable();
    },
  };
}
