import type { VoiceOutput } from './avatar-voice.ts';

const unavailable = 'La voix est indisponible sur ce navigateur. Les messages restent visibles dans le fil.';

function voiceRank(voice: SpeechSynthesisVoice) {
  const name = voice.name.toLowerCase();
  const enhanced = /siri|enhanced|premium|naturel|natural|neural/.test(name);
  const preferred = /\b(flo|shelley|amelie|amélie|thomas|audrey|denise)\b/.test(name);
  return (enhanced ? 50 : 0) + (preferred ? 20 : 0) + (voice.localService ? 8 : 0) + (voice.lang.toLowerCase() === 'fr-fr' ? 5 : 0);
}

interface BrowserVoice extends VoiceOutput {
  voices(): SpeechSynthesisVoice[];
  watchVoices(refresh: () => void): () => void;
  selectVoice(uri: string): void;
}

export function browserSpeech(): BrowserVoice | undefined {
  if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) return;
  const synth = window.speechSynthesis;
  let selectedVoice: string | undefined;

  function voices() {
    return synth.getVoices().filter(voice => /^fr(?:-|$)/i.test(voice.lang))
      .sort((left, right) => voiceRank(right) - voiceRank(left) || left.name.localeCompare(right.name));
  }

  return {
    voices,
    watchVoices(refresh) {
      synth.addEventListener('voiceschanged', refresh);
      return () => synth.removeEventListener('voiceschanged', refresh);
    },
    selectVoice(uri) { selectedVoice = uri; },
    play({ text }, events) {
      const utterance = new SpeechSynthesisUtterance(text);
      const french = voices();
      const voice = french.find(option => option.voiceURI === selectedVoice) ?? french[0];
      if (voice) utterance.voice = voice;
      utterance.lang = voice?.lang ?? 'fr-FR';
      utterance.rate = 0.96;
      utterance.pitch = 1.04;

      let timeout: ReturnType<typeof setTimeout>;
      function stop() {
        detach();
        synth.cancel();
      }
      function detach() {
        clearTimeout(timeout);
        utterance.onstart = null;
        utterance.onend = null;
        utterance.onerror = null;
      }
      function playbackFailed() {
        stop();
        events.finish({ message: unavailable });
      }
      utterance.onstart = () => {
        clearTimeout(timeout);
        timeout = setTimeout(playbackFailed, 45_000);
        events.start();
      };
      utterance.onend = () => { detach(); events.finish(); };
      utterance.onerror = event => {
        detach();
        events.finish(event.error === 'not-allowed'
          ? { message: 'Le navigateur attend un clic pour lire le prochain message.', waitForGesture: true }
          : { message: unavailable });
      };
      timeout = setTimeout(playbackFailed, 6_000);
      try { synth.speak(utterance); } catch { playbackFailed(); }
      return stop;
    },
  };
}
