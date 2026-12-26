// La manette : joystick à gauche (il se place là où le pouce se pose), 4 boutons à droite,
// pause au centre pour l'hôte. Les appuis ne passent pas par React : tout est envoyé immédiatement.
import { useEffect, useRef, type PointerEvent as RPointerEvent } from 'react';
import type { ClientNet, ClientSnapshot } from '../shared/net/client';
import { BTN, CAUSE_LABELS, PLAYER_COLORS, type PlayerPublic } from '../shared/protocol';

interface Props { net: ClientNet; snap: ClientSnapshot; me: PlayerPublic }

const STICK_RADIUS = 64; // px de course du pouce pour atteindre la vitesse maximale
const DEAD_ZONE = 0.12;

const BUTTONS = [
  { id: 'jump', label: 'Saut', bit: BTN.jump },
  { id: 'dash', label: 'Dash', bit: BTN.dash },
  { id: 'interact', label: 'Agir', bit: BTN.interact },
  { id: 'punch', label: 'Coup', bit: BTN.punch },
] as const;

/** Filigrane des boutons : sauter, foncer, frapper, saisir. */
const KANJI: Record<string, string> = { jump: '跳', dash: '走', punch: '打', interact: '取' };

export function Controller({ net, snap, me }: Props) {
  const isHost = snap.hostPid === net.pid;
  const playing = snap.phase === 'playing';
  const zoneRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const stick = useRef({ id: -1, cx: 0, cy: 0, x: 0, y: 0 });
  const held = useRef(new Map<number, number>()); // pointerId → bouton

  const send = () => {
    let b = 0;
    held.current.forEach((bit) => { b |= bit; });
    net.setInput(stick.current.x, stick.current.y, b);
  };

  // Tout relâcher quand la partie s'arrête ou que la manette disparaît.
  useEffect(() => {
    if (!playing) resetAll();
    return resetAll;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  function resetAll() {
    stick.current = { id: -1, cx: 0, cy: 0, x: 0, y: 0 };
    held.current.clear();
    placeBase(null);
    document.querySelectorAll('.pad-btn.down').forEach((el) => el.classList.remove('down'));
    net.setInput(0, 0, 0);
  }

  function placeBase(pos: { x: number; y: number } | null) {
    const base = baseRef.current, knob = knobRef.current;
    if (!base || !knob) return;
    base.classList.toggle('active', !!pos);
    base.style.left = pos ? `${pos.x}px` : '';
    base.style.top = pos ? `${pos.y}px` : '';
    knob.style.transform = 'translate(-50%, -50%)';
  }

  const onStickDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (stick.current.id !== -1 || !playing) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = zoneRef.current!.getBoundingClientRect();
    stick.current = { id: e.pointerId, cx: e.clientX, cy: e.clientY, x: 0, y: 0 };
    placeBase({ x: e.clientX - r.left, y: e.clientY - r.top });
    send();
  };
  const onStickMove = (e: RPointerEvent<HTMLDivElement>) => {
    const s = stick.current;
    if (e.pointerId !== s.id) return;
    let dx = e.clientX - s.cx, dy = e.clientY - s.cy;
    const len = Math.hypot(dx, dy);
    if (len > STICK_RADIUS) { dx *= STICK_RADIUS / len; dy *= STICK_RADIUS / len; }
    const mag = Math.min(len, STICK_RADIUS) / STICK_RADIUS;
    const k = mag < DEAD_ZONE ? 0 : (mag - DEAD_ZONE) / (1 - DEAD_ZONE) / (mag || 1);
    s.x = (dx / STICK_RADIUS) * k;
    s.y = (dy / STICK_RADIUS) * k;
    if (knobRef.current) knobRef.current.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    send();
  };
  const onStickUp = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== stick.current.id) return;
    stick.current = { id: -1, cx: 0, cy: 0, x: 0, y: 0 };
    placeBase(null);
    send();
  };

  const btnDown = (bit: number) => (e: RPointerEvent<HTMLButtonElement>) => {
    if (!playing) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.classList.add('down');
    held.current.set(e.pointerId, bit);
    send();
  };
  const btnUp = (e: RPointerEvent<HTMLButtonElement>) => {
    if (!held.current.has(e.pointerId)) return;
    e.currentTarget.classList.remove('down');
    held.current.delete(e.pointerId);
    send();
  };

  return (
    <main className={`ctrl${me.ghost ? ' is-ghost' : ''}`} onContextMenu={(e) => e.preventDefault()}>
      <div className="ctrl-top">
        <div className="chip">
          <span className="dot" style={{ background: PLAYER_COLORS[me.color] }} />
          <strong>{me.name}</strong>
          <span className="chip-state">{me.ghost ? '☠ Fantôme' : isHost ? '♛ Hôte' : 'Joueur'}</span>
        </div>
        {isHost && playing && (
          <button type="button" className="pause-btn" aria-label="Mettre en pause" onClick={() => net.hostAction('pause')}>
            <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><rect x="4" y="3" width="5" height="16" rx="1.5" fill="currentColor" /><rect x="13" y="3" width="5" height="16" rx="1.5" fill="currentColor" /></svg>
          </button>
        )}
        <div className="chip chip-right">{snap.rtt !== null ? `${snap.rtt} ms` : '—'}</div>
      </div>

      <div ref={zoneRef} className="stick-zone" onPointerDown={onStickDown} onPointerMove={onStickMove} onPointerUp={onStickUp} onPointerCancel={onStickUp}>
        <div ref={baseRef} className="stick-base" aria-hidden="true">
          <div ref={knobRef} className="stick-knob" />
        </div>
        <span className="sr-only">Joystick : pose ton pouce n'importe où dans cette zone</span>
      </div>

      <div className="pad">
        {BUTTONS.map((b) => (
          <button key={b.id} type="button" className={`pad-btn ${b.id}`} data-kanji={KANJI[b.id] ?? ''} onPointerDown={btnDown(b.bit)} onPointerUp={btnUp} onPointerCancel={btnUp} onLostPointerCapture={btnUp}>
            {b.id === 'punch' && me.weapon && !me.ghost ? (
              <span className="btn-weapon"><span>{me.weapon.split(' · ')[0]}</span>{me.weapon.includes(' · ') && <small>{me.weapon.split(' · ')[1]}</small>}</span>
            ) : b.id === 'interact' && !me.ghost && playing ? (
              <span className="btn-weapon"><span>Agir</span><small>prendre · lancer</small></span>
            ) : <span>{b.label}</span>}
          </button>
        ))}
      </div>

      {me.ghost && playing && (
        <div className="ghost-tip" role="status">Tu es mort. Coup : pousser les vivants · Agir près du levier : ouvrir les trappes</div>
      )}

      {snap.phase === 'ended' && <RoundOver net={net} snap={snap} isHost={isHost} />}

      {snap.phase === 'paused' && (
        <div className="ctrl-pause">
          <div className="display pause-word">Pause</div>
          {isHost ? (
            <div className="pause-actions">
              <button className="btn primary big" type="button" onClick={() => net.hostAction('resume')}>Reprendre</button>
              <button className="btn" type="button" onClick={() => net.hostAction('lobby')}>Retour au salon</button>
            </div>
          ) : (
            <p className="lead small">L’hôte va reprendre la partie.</p>
          )}
        </div>
      )}

      <div className="rotate-hint" role="status">
        <div className="display">Tourne ton téléphone</div>
        <p>La manette se tient à l'horizontale.</p>
      </div>
    </main>
  );
}

function RoundOver({ net, snap, isHost }: { net: ClientNet; snap: ClientSnapshot; isHost: boolean }) {
  const r = snap.result;
  const winner = r?.winner ? snap.players.find((p) => p.pid === r.winner) : undefined;
  const rank = r ? r.ranking.findIndex((x) => x.pid === net.pid) : -1;
  const mine = r && rank >= 0 ? r.ranking[rank] : undefined;
  const won = !!r && r.winner === net.pid;
  return (
    <div className="ctrl-pause">
      <div className="display pause-word">{won ? 'Tu as survécu !' : winner ? `${winner.name} gagne` : 'Personne ne survit'}</div>
      {mine && (
        <p className="lead small">
          {rank + 1}{rank === 0 ? 'er' : 'e'} · {mine.kills} kill{mine.kills > 1 ? 's' : ''}{mine.cause ? ` · ${CAUSE_LABELS[mine.cause]}` : ''}
        </p>
      )}
      {isHost ? (
        <div className="pause-actions">
          <button className="btn primary big" type="button" onClick={() => net.hostAction('start')}>Rejouer</button>
          <button className="btn" type="button" onClick={() => net.hostAction('lobby')}>Retour au salon</button>
        </div>
      ) : (
        <p className="lead small">L’hôte choisit la suite.</p>
      )}
    </div>
  );
}
