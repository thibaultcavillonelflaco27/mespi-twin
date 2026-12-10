import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import type { IntentProvider } from './src/avatar.ts';
import { createMistralIntentProvider } from './src/mistral.ts';
import { createSimulationServer } from './src/server.ts';

function simulationServer(classify?: IntentProvider): Plugin {
  return {
    name: 'mespi-simulation',
    configureServer(server) {
      server.middlewares.use(createSimulationServer(classify));
    },
    configurePreviewServer(server) {
      server.middlewares.use(createSimulationServer(classify));
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'MESPI_MISTRAL_');
  const key = env.MESPI_MISTRAL_API_KEY?.trim();
  const classify = key ? createMistralIntentProvider(key, env.MESPI_MISTRAL_MODEL?.trim() || undefined) : undefined;
  return {
    plugins: [react(), simulationServer(classify)],
    server: { host: '127.0.0.1', strictPort: true },
    preview: { host: '127.0.0.1', strictPort: true },
  };
});
