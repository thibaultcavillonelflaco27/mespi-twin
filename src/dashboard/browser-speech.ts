import type { VoiceOutput } from './avatar-voice.ts';

const unavailable = 'La voix est indisponible sur ce navigateur. Les messages restent visibles dans le fil.';

export function browserSpeech(): VoiceOutput | undefined {
  if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) return;
  const synth = window.speechSynthesis;

  return {
    play(text, events) {
      const utterance = new SpeechSynthesisUtterance(text);
      const french = synth.getVoices().filter(voice => /^fr(?:-|$)/i.test(voice.lang));
      const voice = french.find(option => option.localService && option.lang.toLowerCase() === 'fr-fr')
        ?? french.find(option => option.localService) ?? french[0];
      if (voice) utterance.voice = voice;
      utterance.lang = voice?.lang ?? 'fr-FR';
      utterance.rate = 1.04;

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
        events.finish(unavailable);
      }
      utterance.onstart = () => {
        clearTimeout(timeout);
        timeout = setTimeout(playbackFailed, 45_000);
        events.start();
      };
      utterance.onend = () => { detach(); events.finish(); };
      utterance.onerror = () => { detach(); events.finish(unavailable); };
      timeout = setTimeout(playbackFailed, 6_000);
      try { synth.speak(utterance); } catch { playbackFailed(); }
      return stop;
    },
  };
}
