import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { createSimulationServer } from './src/server.ts';

function simulationServer(): Plugin {
  return {
    name: 'mespi-simulation',
    configureServer(server) {
      server.middlewares.use(createSimulationServer());
    },
    configurePreviewServer(server) {
      server.middlewares.use(createSimulationServer());
    },
  };
}

export default defineConfig({
  plugins: [react(), simulationServer()],
  server: { host: '127.0.0.1', strictPort: true },
  preview: { host: '127.0.0.1', strictPort: true },
});
