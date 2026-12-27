// L'écran d'Action ou Vérité : écriture des cartes, roue, carte en grand.
import { useEffect, useRef, useState } from 'react';
import type { HostSnapshot } from '../../shared/net/host';
import { AMBIANCES, type AvPublic, PLAYER_COLORS, type PlayerPublic } from '../../shared/protocol';
import { characterDataUrl } from '../../shared/art/character';
import { Backdrop } from '../Backdrop';
import { LiveCharacter } from '../LiveCharacter';
import { audio } from '../audio/engine';
import { nameClip, voice } from '../audio/voice';
import { line } from '../game/lines';
import { SPIN_MS } from './game';
import './av.css';

export function AvView({ snap, av }: { snap: HostSnapshot; av: AvPublic }) {
  const cur = snap.players.find((p) => p.pid === av.current);
  const host = snap.players.find((p) => p.pid === snap.hostPid);

  useEffect(() => { voice.prepare(snap.players); }, [snap.players.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // le commentateur et les bruitages, une fois par étape
  useEffect(() => {
    if (av.step === 'write') voice.say(line('avEcrire').clips, true);
    else if (av.step === 'spin') voice.stop();
    else if (av.step === 'choose' && cur) { audio.play('gong', 0, 0.6); voice.say([nameClip(cur.name, cur.color), ...line('avTour').clips], true); }
    else if (av.step === 'card') { audio.play('pickup'); voice.say(line(av.kind === 'action' ? 'avAction' : 'avVerite').clips, true); }
    else if (av.step === 'end') { audio.play('win'); voice.say(line('avFin').clips, true); }
  }, [av.step, av.card]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="lobby av">
      <Backdrop />
      <div className="av-inner">
        <header className="av-head">
          <h1 className="display">Action ou Vérité</h1>
          <span className="av-sub">
            {av.cfg.mode === 'perso' ? (av.left && av.step !== 'write' ? `Vos cartes · reste ${av.left.verite} vérité${av.left.verite > 1 ? 's' : ''} et ${av.left.action} action${av.left.action > 1 ? 's' : ''}` : 'Vos cartes')
              : AMBIANCES.filter((a) => av.cfg.ambiances.includes(a.id)).map((a) => a.label).join(' · ')}
          </span>
        </header>
        {av.step === 'write' && <Writing snap={snap} av={av} host={host} />}
        {(av.step === 'spin' || av.step === 'choose') && cur && <Wheel key={av.step === 'spin' ? av.seq : av.seq - 1} players={snap.players} av={av} cur={cur} />}
        {av.step === 'card' && cur && (
          <section className={`av-card ${av.kind}`} key={av.card} aria-live="polite">
            <LiveCharacter color={cur.color} acc={cur.acc} width={230} />
            <div className="av-paper">
              <div className="av-kind display">{av.kind === 'action' ? 'Action' : 'Vérité'}</div>
              <p className={(av.card?.length ?? 0) > 110 ? 'long' : ''}>{av.card}</p>
              <div className="av-who" style={{ background: PLAYER_COLORS[cur.color] }}>{cur.name}</div>
            </div>
          </section>
        )}
        {av.step === 'end' && (
          <section className="av-end">
            <h2 className="display">C'est fini !</h2>
            <div className="av-row">{snap.players.map((p) => <LiveCharacter key={p.pid} color={p.color} acc={p.acc} width={130} mode="winner" />)}</div>
            <p className="av-hint">Ce qui s'est dit ici reste ici. Les cartes sont effacées.</p>
          </section>
        )}
        <p className="av-hint">{
          av.step === 'spin' ? 'La roue choisit…'
            : av.step === 'choose' && cur ? <><strong>{cur.name}</strong> choisit sur son téléphone</>
            : av.step === 'card' && cur ? <>Quand c'est fait, <strong>{cur.name}</strong> appuie sur « Suivant »</>
            : av.step === 'end' && host ? <><strong>{host.name}</strong> peut relancer depuis son téléphone</> : ''
        }</p>
      </div>
    </div>
  );
}

function Writing({ snap, av, host }: { snap: HostSnapshot; av: AvPublic; host?: PlayerPublic }) {
  const total = av.cfg.verite + av.cfg.action;
  return (
    <section className="av-writing">
      <h2 className="display">À vos claviers !</h2>
      <p className="av-hint">
        {[av.cfg.verite && `${av.cfg.verite} vérité${av.cfg.verite > 1 ? 's' : ''}`, av.cfg.action && `${av.cfg.action} action${av.cfg.action > 1 ? 's' : ''}`].filter(Boolean).join(' et ')} par personne.
        Personne ne saura qui a écrit quoi.
      </p>
      <ul className="av-writers">
        {snap.players.map((p) => {
          const w = av.written[p.pid], n = w ? Math.min(total, w.verite + w.action) : 0;
          return (
            <li key={p.pid} style={{ borderColor: PLAYER_COLORS[p.color], opacity: p.connected ? 1 : 0.5 }}>
              <LiveCharacter color={p.color} acc={p.acc} width={92} />
              <strong>{p.name}</strong>
              <span className={n >= total ? 'ok' : ''}>{n >= total ? 'Prêt !' : `${n} / ${total}`}</span>
            </li>
          );
        })}
      </ul>
      {host && <p className="av-hint"><strong>{host.name}</strong> lance la roue quand tout le monde est prêt</p>}
    </section>
  );
}

const R = 250;
/** La roue : un quartier par joueur. Elle s'arrête sur celui que la règle a déjà tiré. */
function Wheel({ players, av, cur }: { players: PlayerPublic[]; av: AvPublic; cur: PlayerPublic }) {
  // les quartiers sont figés pendant le tour, même si quelqu'un se déconnecte
  const [list] = useState(() => { const on = players.filter((p) => p.connected || p.pid === cur.pid); return on; });
  const g = useRef<SVGGElement>(null);
  const n = list.length, step = 360 / n, idx = list.findIndex((p) => p.pid === cur.pid);
  useEffect(() => {
    const el = g.current;
    if (!el || av.step !== 'spin') return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const target = (calm ? 0 : 360 * 5) - (idx + 0.5 + (Math.random() - 0.5) * 0.6) * step, dur = SPIN_MS - 500, t0 = performance.now();
    let raf = 0, last = 0;
    const frame = (now: number) => {
      const k = calm ? 1 : Math.min(1, (now - t0) / dur), a = target * (1 - Math.pow(1 - k, 3.2));
      el.setAttribute('transform', `rotate(${a})`);
      const tick = Math.floor(a / Math.max(step, 30));
      if (tick !== last) { last = tick; audio.play('tick', 0, 0.7); }
      if (k < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const at = (deg: number, r: number) => [Math.sin((deg * Math.PI) / 180) * r, -Math.cos((deg * Math.PI) / 180) * r];
  const done = av.step === 'choose';
  return (
    <section className={`av-wheel ${done ? 'done' : ''}`}>
      <svg viewBox="-280 -290 560 570" role="img" aria-label={done ? `La roue désigne ${cur.name}` : 'La roue tourne'}>
        <circle r={R + 14} fill="#6b3a1c" stroke="#1a0e06" strokeWidth={4} />
        <g ref={g}>
          {list.map((p, i) => {
            const [x0, y0] = at(i * step, R), [x1, y1] = at((i + 1) * step, R), mid = (i + 0.5) * step, size = n > 5 ? 96 : 124;
            return (
              <g key={p.pid}>
                {n === 1 ? <circle r={R} fill={PLAYER_COLORS[p.color]} />
                  : <path d={`M0 0 L${x0} ${y0} A${R} ${R} 0 ${step > 180 ? 1 : 0} 1 ${x1} ${y1} Z`} fill={PLAYER_COLORS[p.color]} stroke="#1a0e06" strokeWidth={4} />}
                <g transform={`rotate(${mid}) translate(0 ${-R + 22})`}>
                  <text textAnchor="middle" y={8} fontSize={n > 5 ? 19 : 24} fontWeight={700} fill="#141a3a" fontFamily="'Zen Maru Gothic', sans-serif">{p.name}</text>
                  <image href={characterDataUrl({ color: p.color, acc: p.acc, width: 200 })} x={-size / 2} y={14} width={size} height={size * 1.08} />
                </g>
              </g>
            );
          })}
        </g>
        <circle r={34} fill="#c8102e" stroke="#1a0e06" strokeWidth={4} />
        <text textAnchor="middle" y={12} fontSize={34} fill="#fff6e8" fontFamily="'Reggae One', sans-serif">祭</text>
        <path d="M-22 -286 L22 -286 L0 -238 Z" fill="#ffb347" stroke="#1a0e06" strokeWidth={4} />
      </svg>
      {done && (
        <div className="av-chosen">
          <LiveCharacter color={cur.color} acc={cur.acc} width={250} />
          <div className="display" style={{ color: PLAYER_COLORS[cur.color] }}>{cur.name}</div>
          <div className="display av-ask">Action ou vérité ?</div>
        </div>
      )}
    </section>
  );
}
