import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { Send, X } from 'lucide-react';
import { teamRoles, type AvatarExpression, type AvatarState } from '../simulation-protocol.ts';
import { formatTime } from '../simulation-time.ts';

const labels: Record<AvatarExpression, string> = {
  accueil: 'Prête à discuter',
  calme: 'Disponible',
  observation: 'Observe le service',
  parole: 'Répond',
  vigilance: 'Vigilance',
  saturation: 'Saturation',
};

const edge = 14;
const gap = 10;

type Point = { x: number; y: number };
type Viewport = { width: number; height: number; launcherSize: number };

function viewportSize(): Viewport {
  const width = window.innerWidth;
  return { width, height: window.visualViewport?.height ?? window.innerHeight, launcherSize: width <= 700 ? 56 : 84 };
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function clampLauncher(point: Point, viewport: Viewport): Point {
  return {
    x: clamp(point.x, edge, viewport.width - edge - viewport.launcherSize),
    y: clamp(point.y, edge, viewport.height - edge - viewport.launcherSize),
  };
}

function placePanel(point: Point, { width, height, launcherSize }: Viewport) {
  const panelWidth = Math.min(440, width - 2 * edge);
  const panelHeight = Math.min(515, height - 2 * edge);
  const left = point.x - gap - panelWidth;
  const right = point.x + launcherSize + gap;
  if (left >= edge || right + panelWidth <= width - edge) {
    return {
      left: left >= edge ? left : right,
      top: clamp(point.y + launcherSize - panelHeight, edge, height - edge - panelHeight),
      width: panelWidth, height: panelHeight, overlay: false,
    };
  }
  const above = point.y - edge - gap;
  const belowButton = point.y + launcherSize + gap;
  const below = height - edge - belowButton;
  const room = Math.max(above, below);
  const overlay = room < Math.min(270, panelHeight);
  const fittedHeight = overlay ? panelHeight : Math.min(panelHeight, room);
  return {
    left: clamp(point.x + launcherSize - panelWidth, edge, width - edge - panelWidth),
    top: overlay ? edge : above >= below ? point.y - gap - fittedHeight : belowButton,
    width: panelWidth, height: fittedHeight, overlay,
  };
}

export function AvatarChat({ avatar, voiceExpression, baselineHour, run, connected, open, prompt, onOpenChange }: {
  avatar: AvatarState; voiceExpression: AvatarExpression | null; baselineHour: number; run: number;
  connected: boolean; open: boolean; onOpenChange: (open: boolean) => void;
  prompt?: { text: string };
}) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [viewport, setViewport] = useState(viewportSize);
  const [position, setPosition] = useState<Point>();
  const [dragging, setDragging] = useState(false);
  const [lastSeen, setLastSeen] = useState(0);
  const launcher = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const followsLatest = useRef(true);
  const drag = useRef<{ id: number; origin: Point; start: Point; moved: boolean } | null>(null);
  const ignoreClick = useRef(false);
  const lastMessage = avatar.messages.at(-1)?.id;
  const comparisonMessage = avatar.messages.filter(message => message.comparisonReady && message.run === run).at(-1);
  const expression = avatar.expression === 'accueil' ? 'accueil' : voiceExpression ?? avatar.expression;
  const disabled = !connected || sending || avatar.pending;
  const origin = clampLauncher(position ?? { x: viewport.width, y: viewport.height }, viewport);
  const { overlay, ...panel } = placePanel(origin, viewport);
  const unread = !open && avatar.messages.some(message => message.role === 'avatar' && message.id > lastSeen);

  useEffect(() => {
    if (prompt) {
      setDraft(prompt.text);
      input.current?.focus({ preventScroll: true });
    }
  }, [prompt]);

  useEffect(() => {
    function resize() {
      const next = viewportSize();
      setViewport(next);
      setPosition(previous => previous && clampLauncher(previous, next));
    }
    window.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      window.visualViewport?.removeEventListener('resize', resize);
    };
  }, []);

  useEffect(() => {
    if (open) {
      followsLatest.current = true;
      input.current?.focus({ preventScroll: true });
    }
  }, [open]);

  useEffect(() => {
    if (log.current && followsLatest.current) log.current.scrollTop = log.current.scrollHeight;
    if (open || lastMessage === undefined) setLastSeen(lastMessage ?? 0);
  }, [open, lastMessage, avatar.pending]);

  function beginDrag(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    ignoreClick.current = false;
    drag.current = { id: event.pointerId, origin, start: { x: event.clientX, y: event.clientY }, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    const dx = event.clientX - gesture.start.x;
    const dy = event.clientY - gesture.start.y;
    if (!gesture.moved && Math.hypot(dx, dy) < 5) return;
    gesture.moved = true;
    setDragging(true);
    setPosition(clampLauncher({ x: gesture.origin.x + dx, y: gesture.origin.y + dy }, viewport));
  }

  function endDrag(event: PointerEvent<HTMLButtonElement>) {
    if (drag.current?.id !== event.pointerId) return;
    ignoreClick.current = drag.current.moved;
    drag.current = null;
    setDragging(false);
  }

  function close() {
    onOpenChange(false);
    launcher.current?.focus({ preventScroll: true });
  }

  function moveWithKeyboard(event: KeyboardEvent<HTMLButtonElement>) {
    const shifts: Record<string, Point> = { ArrowLeft: { x: -24, y: 0 }, ArrowRight: { x: 24, y: 0 }, ArrowUp: { x: 0, y: -24 }, ArrowDown: { x: 0, y: 24 } };
    const shift = shifts[event.key];
    if (!shift) return;
    event.preventDefault();
    setPosition(clampLauncher({ x: origin.x + shift.x, y: origin.y + shift.y }, viewport));
  }

  async function send(text: string) {
    if (disabled || !text.trim()) return;
    setSending(true);
    setError('');
    followsLatest.current = true;
    try {
      const response = await fetch('/api/simulation/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      if (!response.ok) {
        const body = await response.json() as { error?: string };
        setError(body.error ?? 'Le message n’a pas pu être envoyé.');
        return;
      }
      setDraft(previous => previous.trim() === text.trim() ? '' : previous);
    } catch {
      setError('Connexion au serveur interrompue.');
    } finally {
      setSending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(draft);
  }

  return (
    <>
      <button ref={launcher} type="button" className={`avatar-launcher avatar-${expression}${dragging ? ' avatar-dragging' : ''}`}
        style={{ left: origin.x, top: origin.y, width: viewport.launcherSize, height: viewport.launcherSize }}
        aria-expanded={open} aria-controls={open ? 'avatar-chat' : undefined}
        aria-label={open ? 'Fermer la conversation' : unread ? 'Ouvrir la conversation, nouveaux messages' : 'Ouvrir la conversation'}
        title="Cliquer pour ouvrir ou fermer. Faire glisser pour déplacer."
        onPointerDown={beginDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}
        onKeyDown={moveWithKeyboard} onClick={event => { if (!ignoreClick.current || event.detail === 0) onOpenChange(!open); }}>
        <img src={`/avatars/mespi-${expression}.png`} width="84" height="84" alt="" draggable={false} />
        {unread && <i className="avatar-unread" aria-hidden="true" />}
      </button>
      {open && <section className={`avatar-chat${overlay ? ' avatar-chat-overlay' : ''}`} id="avatar-chat" role="dialog"
        aria-label="Conversation avec l’avatar" style={panel} onKeyDown={event => { if (event.key === 'Escape') close(); }}>
        <div className="avatar-chat-bar">
          <span className={`avatar-expression avatar-expression-${expression}`}><i />{labels[expression]}</span>
          <button type="button" className="avatar-close" aria-label="Fermer le fil" onClick={close}><X size={20} aria-hidden="true" /></button>
        </div>
        <div className="avatar-log" role="log" aria-label="Fil de discussion" ref={log} onScroll={event => {
          const element = event.currentTarget;
          followsLatest.current = element.scrollHeight - element.scrollTop - element.clientHeight < 28;
        }}>
          {avatar.expression === 'accueil' && <article className="avatar-message message-avatar avatar-greeting">
            <p>Bonjour ! Je peux t’aider à comprendre ce qui se passe dans le service.</p>
            <button type="button" disabled={disabled} onClick={() => void send('Pourquoi la file s’allonge ?')}>Pourquoi la file s’allonge ?</button>
          </article>}
          {avatar.messages.map(message => <article key={message.id}
            className={`avatar-message message-${message.role}${message.alert ? ` message-alert-${message.alert}` : ''}`}>
            <header><strong>{message.role === 'user' ? 'Toi · Chef de service' : message.briefing ? 'MESPI · Point d’équipe' : message.forecast ? 'MESPI · Projection' : 'MESPI'}</strong>
              <span><time>{formatTime(message.minute * 60, baselineHour)}</time></span>
            </header>
            {message.briefing ? <dl className="briefing-roles">
              {message.briefing.map(item => <div key={item.role}><dt>{teamRoles[item.role]}</dt><dd>{item.text}</dd></div>)}
            </dl> : <p>{message.text}</p>}
            {message === comparisonMessage && <a className="comparison-link" href="#comparaison" onClick={() => onOpenChange(false)}>Voir le résultat</a>}
          </article>)}
          {avatar.pending && <p className="avatar-typing">Je prépare la réponse…</p>}
        </div>
        <div className="chat-actions">
          <button className="button secondary" type="button" disabled={disabled}
            onClick={() => void send('Fais le point avec l’équipe')}>Demander un point d’équipe</button>
          {avatar.proposalAvailable && <button className="button primary" type="button" disabled={disabled}
            onClick={() => void send('Lance le comparatif')}>Lancer le test</button>}
        </div>
        <form className="avatar-form" onSubmit={submit}>
          <label className="sr-only" htmlFor="avatar-message">Écrire à la mascotte</label>
          <input ref={input} id="avatar-message" value={draft} maxLength={500} placeholder="Écris une question…" autoComplete="off"
            onChange={event => setDraft(event.target.value)} />
          <button type="submit" className="button" disabled={disabled || !draft.trim()} aria-label="Envoyer le message"><Send size={17} aria-hidden="true" /></button>
        </form>
        {error && <p className="avatar-error" role="alert">{error}</p>}
      </section>}
    </>
  );
}
