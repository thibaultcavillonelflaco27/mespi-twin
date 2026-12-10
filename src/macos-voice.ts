import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const say = '/usr/bin/say';
const frenchVoices = [
  { id: 'thomas', label: 'Thomas · macOS', name: 'Thomas' },
  { id: 'jacques', label: 'Jacques · macOS', name: 'Jacques' },
  { id: 'shelley', label: 'Shelley · macOS', name: 'Shelley (Français (France))' },
];

export function createMacVoice() {
  let probe: Promise<typeof frenchVoices> | undefined;
  function available() {
    probe ??= process.platform === 'darwin'
      ? run(say, ['-v', '?'], { timeout: 3_000 })
        .then(({ stdout }) => frenchVoices.filter(voice => stdout.split('\n').some(line => line.startsWith(`${voice.name} `) && line.includes('fr_FR'))))
        .catch(() => [])
      : Promise.resolve([]);
    return probe;
  }

  return {
    async options() {
      return (await available()).map(({ id, label }) => ({ id, label }));
    },
    async render(id: string, text: string) {
      const voice = (await available()).find(option => option.id === id);
      if (!voice) return;
      const directory = await mkdtemp(join(tmpdir(), 'mespi-audio-'));
      const path = join(directory, 'voice.wav');
      try {
        await run(say, ['-v', voice.name, '--data-format=LEI16@22050', '-o', path, '--', text], { timeout: 8_000 });
        const wav = await readFile(path);
        if (wav.length <= 4_096 || wav.toString('ascii', 8, 12) !== 'WAVE') throw new Error('Empty voice render');
        return wav;
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    },
  };
}
