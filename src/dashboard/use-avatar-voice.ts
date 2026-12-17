import { useEffect, useRef, useState } from 'react';
import type { DashboardState } from '../simulation-protocol.ts';
import { createAvatarVoice, type VoiceState } from './avatar-voice.ts';
import { browserSpeech } from './browser-speech.ts';
import { macosAudio, type MacVoiceOption } from './macos-audio.ts';

type VoiceChoice = { voiceURI: string; name: string; source: 'browser' | 'mac'; id: string };

export function useAvatarVoice(dashboard: DashboardState | undefined) {
  const avatar = dashboard?.avatar;
  const status = dashboard?.status;
  const minute = dashboard?.snapshot.minute;
  const occupancy = dashboard ? 100 * (dashboard.capacity.beds - dashboard.snapshot.beds.available) / dashboard.capacity.beds : 0;
  const run = dashboard?.run;
  const [speech] = useState(browserSpeech);
  const [native] = useState(() => typeof Audio === 'function' ? macosAudio() : undefined);
  const [state, setState] = useState<VoiceState>({ enabled: !!(speech || native), expression: null });
  const chosen = useRef<VoiceChoice | undefined>(undefined);
  const [player] = useState(() => (speech || native) ? createAvatarVoice({
    play(message, events) {
      const option = chosen.current;
      if (option?.source === 'mac' && native) {
        native.selectVoice(option.id);
        return native.play(message, events);
      }
      if (speech) {
        if (option?.source === 'browser') speech.selectVoice(option.id);
        return speech.play(message, events);
      }
      events.finish({ message: 'Aucune voix française disponible pour le moment.' });
      return () => {};
    },
  }, setState) : undefined);
  const [browserVoices, setBrowserVoices] = useState(() => speech?.voices() ?? []);
  const [macVoices, setMacVoices] = useState<MacVoiceOption[]>([]);
  const [selection, setSelection] = useState('');
  const voices: VoiceChoice[] = [
    ...macVoices.map(option => ({ voiceURI: `mac:${option.id}`, name: option.label, source: 'mac' as const, id: option.id })),
    ...browserVoices.map(option => ({ voiceURI: `browser:${option.voiceURI}`, name: option.name, source: 'browser' as const, id: option.voiceURI })),
  ];
  const choice = voices.find(voice => voice.voiceURI === selection) ?? voices[0];

  useEffect(() => {
    chosen.current = choice;
  }, [choice]);

  useEffect(() => {
    if (avatar && status && run !== undefined && minute !== undefined) player?.sync(avatar, status, { minute, run, occupancy });
  }, [avatar, status, minute, run, occupancy, player]);

  useEffect(() => {
    if (!player) return;
    const activate = (event: Event) => { if (event.isTrusted) player.activate(); };
    window.addEventListener('click', activate);
    window.addEventListener('keydown', activate);
    return () => {
      window.removeEventListener('click', activate);
      window.removeEventListener('keydown', activate);
      player.mute();
    };
  }, [player]);

  useEffect(() => {
    return speech?.watchVoices(() => setBrowserVoices(speech.voices()));
  }, [speech]);

  useEffect(() => {
    if (!native) return;
    const request = new AbortController();
    void fetch('/api/simulation/voices', { signal: request.signal })
      .then(async response => {
        if (response.ok) setMacVoices(await response.json() as MacVoiceOption[]);
      })
      .catch(() => { /* The browser voices remain available. */ });
    return () => request.abort();
  }, [native]);

  return {
    ...state, supported: !!speech || macVoices.length > 0, voices,
    voiceURI: choice?.voiceURI ?? '',
    interrupt: player?.interrupt,
    selectVoice(uri: string) {
      player?.interrupt();
      setSelection(uri);
    },
    toggle() {
      if (state.enabled) player?.mute();
      else player?.enable();
    },
  };
}
