import type { VoiceOutput } from './avatar-voice.ts';

export interface MacVoiceOption { id: string; label: string }

export function macosAudio(): VoiceOutput & { selectVoice(id: string): void } {
  const audio = new Audio();
  let voice = '';

  return {
    selectVoice(id) { voice = id; },
    play(message, events) {
      let open = true;
      const timeout = setTimeout(() => fail(), 8_000);

      function stop() {
        open = false;
        clearTimeout(timeout);
        audio.onplaying = null;
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }

      function fail(waitForGesture = false) {
        if (!open) return;
        stop();
        events.finish(waitForGesture
          ? { message: 'Le navigateur attend un clic pour lire le prochain message.', waitForGesture: true }
          : { message: 'La voix sélectionnée est indisponible. Essaie une autre voix dans le menu.' });
      }

      audio.onplaying = () => { clearTimeout(timeout); events.start(); };
      audio.onended = () => { stop(); events.finish(); };
      audio.onerror = () => fail();
      const query = new URLSearchParams({ voice, id: String(message.id), conversation: message.conversationId });
      audio.src = `/api/simulation/voice?${query}`;
      void audio.play().catch(error => fail(error.name === 'NotAllowedError'));
      return stop;
    },
  };
}
