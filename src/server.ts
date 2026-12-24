import type { IncomingMessage, ServerResponse } from 'node:http';
import { createAvatar, type IntentProvider } from './avatar.ts';
import { createMacVoice } from './macos-voice.ts';
import { decisions, exercises, isServiceParameters, speeds, type DashboardState, type SessionCommand, type SessionState } from './simulation-protocol.ts';
import { createSession } from './simulation-session.ts';
import { validateSyntheticDay } from './day-validation.ts';

function sendJson(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

function parseCommand(value: unknown): SessionCommand | undefined {
  if (typeof value !== 'object' || value === null || !('type' in value)) return;
  switch (value.type) {
    case 'exercise':
      if ('minute' in value && exercises.some(item => item.minute === value.minute)) {
        return { type: 'exercise', minute: Number(value.minute) };
      }
      return;
    case 'compare':
    case 'play-decision': {
      if (!('decision' in value && 'delay' in value && 'run' in value && 'minute' in value)) return;
      const decision = decisions.find(option => option === value.decision);
      const { run, minute, delay } = value;
      if (!decision || typeof run !== 'number' || typeof minute !== 'number' || typeof delay !== 'number'
        || !Number.isInteger(delay) || delay < 1 || delay >= 60) return;
      return { type: value.type, run, minute, decision, delay };
    }
    case 'open-replay':
      return { type: value.type };
    case 'seek-replay':
      if ('run' in value && typeof value.run === 'number' && 'minute' in value && typeof value.minute === 'number') {
        return { type: value.type, run: value.run, minute: value.minute };
      }
      return;
    case 'step-replay':
    case 'rewind-decision':
      if ('run' in value && typeof value.run === 'number') return { type: value.type, run: value.run };
      return;
    case 'start':
      if (!('parameters' in value)) return { type: 'start' };
      if (isServiceParameters(value.parameters)) return { type: 'start', parameters: value.parameters };
      return;
    case 'pause':
    case 'resume':
    case 'stop':
      return { type: value.type };
    case 'speed':
      if (!('speed' in value)) return;
      const speed = speeds.find(option => option === value.speed);
      if (speed !== undefined) return { type: 'speed', speed };
  }
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  let body = '';
  request.setEncoding('utf8');
  for await (const chunk of request) {
    if (body.length <= 4_096) body += chunk.slice(0, 4_097 - body.length);
  }
  if (body.length > 4_096) return;
  try {
    return JSON.parse(body);
  } catch {
    return;
  }
}

export function createSimulationServer(classify?: IntentProvider, now = () => performance.now()) {
  const session = createSession(now);
  const avatar = createAvatar(classify, now);
  const macVoice = createMacVoice();
  const clients = new Set<ServerResponse>();
  let timer: ReturnType<typeof setInterval> | undefined;

  function dashboard(state = session.read()): DashboardState {
    return { ...state, avatar: avatar.read(state) };
  }

  function broadcast(state = session.read()) {
    const message = `data: ${JSON.stringify(dashboard(state))}\n\n`;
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
    response.write(`data: ${JSON.stringify(dashboard())}\n\n`);
    clients.add(response);
    response.once('close', () => {
      clients.delete(response);
      stopStreamingIfEmpty();
    });
    timer ??= setInterval(broadcast, 250);
    timer.unref();
  }

  function handleCommand(body: unknown, response: ServerResponse) {
    const command = parseCommand(body);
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
    sendJson(response, 200, dashboard(state));
  }

  async function handleChat(body: unknown, response: ServerResponse) {
    const text = body && typeof body === 'object' && 'text' in body && typeof body.text === 'string'
      ? body.text.trim() : '';
    if (!text || text.length > 500) {
      sendJson(response, 400, { error: 'Écris un message de 1 à 500 caractères.' });
      return;
    }
    if (avatar.pending) {
      sendJson(response, 409, { error: 'La mascotte prépare encore sa réponse.' });
      return;
    }
    const state = session.read();
    const reply = avatar.submit(text, state, (referenceRun: number): SessionState | undefined => {
      const current = session.read();
      if (current.run === referenceRun) {
        return session.dispatch({ type: 'launch-variant' });
      }
    });
    broadcast();
    await reply;
    const updated = session.read();
    broadcast(updated);
    sendJson(response, 200, dashboard(updated));
  }

  async function handlePost(request: IncomingMessage, response: ServerResponse, isChat: boolean) {
    if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
      sendJson(response, 415, { error: 'Le format attendu est application/json.' });
      return;
    }
    try {
      const body = await readJson(request);
      if (isChat) await handleChat(body, response);
      else handleCommand(body, response);
    } catch {
      if (!response.destroyed) sendJson(response, 500, { error: 'La demande a échoué.' });
    }
  }

  async function handleVoice(query: URLSearchParams, response: ServerResponse) {
    const text = avatar.speechText(query.get('conversation') ?? '', Number(query.get('id')));
    if (!text) {
      sendJson(response, 404, { error: 'Message introuvable.' });
      return;
    }
    try {
      const wav = await macVoice.render(query.get('voice') ?? '', text);
      if (response.destroyed) return;
      if (!wav) {
        sendJson(response, 404, { error: 'Voix indisponible.' });
        return;
      }
      response.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': wav.length, 'Cache-Control': 'no-store' });
      response.end(wav);
    } catch {
      if (!response.destroyed) sendJson(response, 503, { error: 'Synthèse vocale indisponible.' });
    }
  }

  return (request: IncomingMessage, response: ServerResponse, next: () => void) => {
    const path = request.url?.split('?')[0];
    if (path === '/api/simulation' && request.method === 'GET') {
      sendJson(response, 200, dashboard());
    } else if (path === '/api/simulation/validation' && request.method === 'GET') {
      sendJson(response, 200, validateSyntheticDay());
    } else if (path === '/api/simulation/events' && request.method === 'GET') {
      stream(response);
    } else if (path === '/api/simulation/voices' && request.method === 'GET') {
      void macVoice.options().then(voices => sendJson(response, 200, voices));
    } else if (path === '/api/simulation/voice' && request.method === 'GET') {
      void handleVoice(new URL(request.url!, 'http://localhost').searchParams, response);
    } else if ((path === '/api/simulation/commands' || path === '/api/simulation/chat') && request.method === 'POST') {
      void handlePost(request, response, path === '/api/simulation/chat');
    } else {
      next();
    }
  };
}
