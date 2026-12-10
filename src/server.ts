import type { IncomingMessage, ServerResponse } from 'node:http';
import { speeds, type SessionCommand, type SessionState } from './simulation-protocol.ts';
import { createSession } from './simulation-session.ts';

function sendJson(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

function parseCommand(value: unknown): SessionCommand | undefined {
  if (typeof value !== 'object' || value === null || !('type' in value)) return;
  switch (value.type) {
    case 'start':
    case 'pause':
    case 'resume':
    case 'stop':
    case 'launch-variant':
      return { type: value.type };
    case 'view-scenario':
      if ('scenario' in value && (value.scenario === 'reference' || value.scenario === 'variant')) {
        return { type: 'view-scenario', scenario: value.scenario };
      }
      return;
    case 'speed':
      if (!('speed' in value)) return;
      const speed = speeds.find(option => option === value.speed);
      if (speed !== undefined) return { type: 'speed', speed };
  }
}

async function readCommand(request: IncomingMessage): Promise<SessionCommand | undefined> {
  let body = '';
  request.setEncoding('utf8');
  for await (const chunk of request) {
    if (body.length <= 1_024) body += chunk.slice(0, 1_025 - body.length);
  }
  if (body.length > 1_024) return;
  try {
    return parseCommand(JSON.parse(body));
  } catch {
    return;
  }
}

export function createSimulationServer() {
  const session = createSession();
  const clients = new Set<ServerResponse>();
  let timer: ReturnType<typeof setInterval> | undefined;

  function broadcast(state: SessionState) {
    const message = `data: ${JSON.stringify(state)}\n\n`;
    for (const client of clients) {
      if (!client.writableNeedDrain) client.write(message);
    }
  }

  function stopStreamingIfEmpty() {
    if (clients.size === 0) {
      clearInterval(timer);
      timer = undefined;
    }
  }

  function stream(response: ServerResponse) {
    response.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    });
    response.write(`data: ${JSON.stringify(session.read())}\n\n`);
    clients.add(response);
    response.once('close', () => {
      clients.delete(response);
      stopStreamingIfEmpty();
    });
    timer ??= setInterval(() => broadcast(session.read()), 250);
    timer.unref();
  }

  async function handleCommand(request: IncomingMessage, response: ServerResponse) {
    if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
      sendJson(response, 415, { error: 'Le format attendu est application/json.' });
      return;
    }
    const command = await readCommand(request);
    if (!command) {
      sendJson(response, 400, { error: 'Commande invalide.' });
      return;
    }
    const state = session.dispatch(command);
    if (!state) {
      sendJson(response, 409, { error: 'Cette commande est indisponible dans cet état.' });
      return;
    }
    broadcast(state);
    sendJson(response, 200, state);
  }

  return (request: IncomingMessage, response: ServerResponse, next: () => void) => {
    const path = request.url?.split('?')[0];
    if (path === '/api/simulation' && request.method === 'GET') {
      sendJson(response, 200, session.read());
    } else if (path === '/api/simulation/events' && request.method === 'GET') {
      stream(response);
    } else if (path === '/api/simulation/commands' && request.method === 'POST') {
      void handleCommand(request, response).catch(() => {
        if (!response.destroyed) sendJson(response, 500, { error: 'La commande a échoué.' });
      });
    } else {
      next();
    }
  };
}
