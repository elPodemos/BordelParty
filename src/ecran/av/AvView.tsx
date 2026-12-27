// L'écran d'Action ou Vérité : écriture des cartes, roue, carte en grand.
import { useEffect, useRef, useState } from 'react';
import type { HostSnapshot } from '../../shared/net/host';
import { AMBIANCES, AV_SKIPS, KIND_NAME, LEVELS, isVote, sideName, type AvPublic, type AvTimer, PLAYER_COLORS, type PlayerPublic } from '../../shared/protocol';
import { characterDataUrl } from '../../shared/art/character';
import { Backdrop } from '../Backdrop';
import { LiveCharacter } from '../LiveCharacter';
import { Confetti } from '../Confetti';
import { motion } from '../motion';
import { audio } from '../audio/engine';
import { nameClip, voice } from '../audio/voice';
import { line } from '../game/lines';
import { SPIN_MS } from './game';
import './av.css';

export function AvView({ snap, av }: { snap: HostSnapshot; av: AvPublic }) {
  const cur = snap.players.find((p) => p.pid === av.current);
  const host = snap.players.find((p) => p.pid === snap.hostPid);

  useEffect(() => { voice.prepare(snap.players); }, [snap.players.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const special = av.kind !== null && av.kind !== 'verite' && av.kind !== 'action';

  // le commentateur et les bruitages, une fois par étape
  useEffect(() => {
    if (av.step === 'write') voice.say(line('avEcrire').clips, true);
    else if (av.step === 'spin') voice.stop();
    else if (av.step === 'choose' && cur) { audio.play('gong', 0, 0.6); voice.say([nameClip(cur.name, cur.color), ...line('avTour').clips], true); }
    else if (av.step === 'announce') { audio.play('gong', 0, 0.6); voice.say(line(av.kind === 'duo' ? 'avDuo' : av.kind === 'duel' ? 'avDuel' : av.kind === 'equipe' ? 'avEquipe' : 'avGroupe').clips, true); }
    else if (av.step === 'result') { audio.play('win'); voice.say(line('avResultat').clips, true); }
    else if (av.step === 'gage') { audio.play('pickup'); voice.say(line('avGage').clips, true); }
    else if (av.step === 'card' && special) audio.play('pickup');
    else if (av.step === 'card') { audio.play('pickup'); if (av.skips === AV_SKIPS) voice.say(line(av.kind === 'action' ? 'avAction' : 'avVerite').clips, true); }
    else if (av.step === 'end') { audio.play('win'); voice.say(line('avFin').clips, true); }
  }, [av.step, av.card]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (av.timer?.done) { audio.play('gong', 0, 0.9); voice.say(line('avTemps').clips, true); } }, [av.timer?.done]);

  return (
    <div className="lobby av">
      <Backdrop />
      <div className="av-inner">
        <header className="av-head">
          <h1 className="display">Action ou Vérité</h1>
          <span className="av-sub">
            {av.cfg.mode === 'perso' ? (av.left && av.step !== 'write' ? `Vos cartes · reste ${av.left.verite} vérité${av.left.verite > 1 ? 's' : ''} et ${av.left.action} action${av.left.action > 1 ? 's' : ''}` : 'Vos cartes')
              : AMBIANCES.filter((a) => av.cfg.ambiances.includes(a.id)).map((a) => a.label).join(' · ') + ` (${LEVELS.find((l) => l.id === av.cfg.level)?.label.toLowerCase()})`}
          </span>
        </header>
        {av.step === 'write' && <Writing snap={snap} av={av} host={host} />}
        {(av.step === 'spin' || av.step === 'choose') && (cur || special) && <Wheel key={av.step === 'spin' ? av.seq : av.seq - 1} players={snap.players} av={av} cur={cur} />}
        {(av.step === 'announce' || av.step === 'result') && <Confetti key={av.step} />}
        {(av.step === 'announce' || av.step === 'result' || av.step === 'gage' || (av.step === 'card' && special)) && <Special players={snap.players} av={av} />}
        {av.step === 'card' && !special && cur && (
          <section className={`av-card ${av.kind}`} key={av.card} aria-live="polite">
            <LiveCharacter color={cur.color} acc={cur.acc} width={230} />
            <div className="av-paper">
              <div className="av-kind display">{av.kind === 'action' ? 'Action' : 'Vérité'}</div>
              <p className={(av.card?.length ?? 0) > 110 ? 'long' : ''}>{av.card}</p>
              {av.timer && <Countdown key={av.seq} timer={av.timer} />}
              <div className="av-who" style={{ background: PLAYER_COLORS[cur.color] }}>{cur.name}</div>
            </div>
          </section>
        )}
        {av.step === 'end' && (
          <section className="av-end">
            <Confetti n={110} />
            <h2 className="display">C'est fini !</h2>
            <div className="av-row">{snap.players.map((p) => <LiveCharacter key={p.pid} color={p.color} acc={p.acc} width={130} mode="winner" />)}</div>
            <p className="av-hint">Ce qui s'est dit ici reste ici. Les cartes sont effacées.</p>
          </section>
        )}
        <p className="av-hint">{
          av.step === 'spin' ? 'La roue choisit…'
            : av.step === 'choose' && cur ? <><strong>{cur.name}</strong> choisit sur son téléphone</>
            : av.step === 'card' && cur ? <>Quand c'est fait, <strong>{cur.name}</strong> appuie sur « Suivant » · {av.skips > 0 ? `${av.skips} skip${av.skips > 1 ? 's' : ''} possible${av.skips > 1 ? 's' : ''}` : 'plus de skip'}</>
            : av.step === 'card' && isVote(av.kind) ? 'Votez sur vos téléphones'
            : av.step === 'card' && av.kind === 'duo' ? <>Quand c'est fait, l'un des deux appuie sur « Suivant »</>
            : av.step === 'card' && special ? <>Le groupe désigne le gagnant, <strong>{host?.name}</strong> l'indique sur son téléphone</>
            : av.step === 'gage' ? <>Quand c'est fait, appuyez sur « Suivant »</>
            : av.step === 'result' && host ? <><strong>{host.name}</strong> relance la roue</>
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

/** Le chrono de la carte. L'écran compte, le gong final vient de la règle du jeu. */
function Countdown({ timer }: { timer: AvTimer }) {
  const [left, setLeft] = useState(timer.secs);
  useEffect(() => {
    if (!timer.run) { setLeft(timer.done ? 0 : timer.secs); return; }
    const end = performance.now() + timer.secs * 1000;
    let last = timer.secs;
    setLeft(last);
    const id = window.setInterval(() => {
      const s = Math.max(0, Math.ceil((end - performance.now()) / 1000));
      if (s !== last) { last = s; setLeft(s); if (s > 0 && s <= 5) audio.play('tick', 0, 1); }
    }, 100);
    return () => clearInterval(id);
  }, [timer.run, timer.done]); // eslint-disable-line react-hooks/exhaustive-deps
  const r = 52, c = 2 * Math.PI * r;
  return (
    <div className={`av-clock ${timer.run ? 'run' : ''} ${(timer.run && left <= 5) || timer.done ? 'hot' : ''}`} role="timer" aria-label={`${left} secondes`}>
      <svg viewBox="-64 -64 128 128" aria-hidden="true">
        <circle r={r} className="track" />
        <circle r={r} className="bar" transform="rotate(-90)" strokeDasharray={c} strokeDashoffset={c * (1 - left / timer.secs)} />
        <text textAnchor="middle" y={15} fontSize={42}>{left >= 60 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : left}</text>
      </svg>
    </div>
  );
}

function Side({ players, pids, name, mode }: { players: PlayerPublic[]; pids: string[]; name?: string; mode?: 'winner' | 'dead' }) {
  const list = pids.map((id) => players.find((p) => p.pid === id)).filter((p): p is PlayerPublic => !!p);
  const w = list.length > 2 ? 84 : list.length > 1 ? 110 : 190;
  return (
    <div className="av-side">
      {name && <h3 className="display">{name}</h3>}
      <div className={list.length > 1 ? 'many' : ''}>
        {list.map((p) => <figure key={p.pid}><LiveCharacter color={p.color} acc={p.acc} width={w} mode={mode} /><figcaption style={{ color: PLAYER_COLORS[p.color] }}>{p.name}</figcaption></figure>)}
      </div>
    </div>
  );
}

/** Tours spéciaux : annonce, carte, résultat du vote, gage. */
function Special({ players, av }: { players: PlayerPublic[]; av: AvPublic }) {
  const title = av.kind ? KIND_NAME[av.kind] : '', team = av.kind === 'equipe';
  const side = (i: number, mode?: 'winner' | 'dead') => <Side players={players} pids={av.sides[i] ?? []} name={team ? sideName(av, players, i) : undefined} mode={mode} />;
  if (av.step === 'announce') return (
    <section className="av-announce">
      <h2 className="display">{isVote(av.kind) ? 'Tout le monde !' : title}</h2>
      {isVote(av.kind)
        ? <div className="av-row">{players.filter((p) => p.connected).map((p) => <LiveCharacter key={p.pid} color={p.color} acc={p.acc} width={130} mode="winner" />)}</div>
        : <div className="av-versus">{side(0)}<span className="display">{av.kind === 'duo' ? '&' : 'VS'}</span>{side(1)}</div>}
    </section>
  );
  const options = av.kind === 'prefere' ? av.card?.split(' | ') ?? [] : [];
  if (av.step === 'result' && av.tally) {
    const rows = players.filter((p) => av.tally![p.pid]).sort((a, b) => av.tally![b.pid] - av.tally![a.pid]), max = rows.length ? av.tally[rows[0].pid] : 0;
    return (
      <section className="av-result">
        <p>{av.card}</p>
        <ul>{rows.map((p) => (
          <li key={p.pid} className={av.tally![p.pid] === max ? 'top' : ''}>
            <LiveCharacter color={p.color} acc={p.acc} width={rows.length > 5 ? 84 : 130} mode={av.tally![p.pid] === max ? 'winner' : 'lobby'} />
            <strong style={{ color: PLAYER_COLORS[p.color] }}>{p.name}</strong><span className="display">{av.tally![p.pid]} voix</span>
          </li>
        ))}</ul>
        {!rows.length && <p>Personne n'a voté.</p>}
      </section>
    );
  }
  if (av.kind === 'prefere') return (
    <section className="av-pref">
      <h2 className="display">{title}</h2>
      <div>{options.map((t, i) => (
        <div key={t} className={`opt o${i}`}>
          <p>{t}</p>
          {av.camps && <><span className="display">{av.camps[i].length}</span><Side players={players} pids={av.camps[i]} /></>}
        </div>
      ))}</div>
      {!av.camps && <Voters players={players} voted={av.voted} />}
    </section>
  );
  const gage = av.step === 'gage', two = av.sides.length === 2;
  return (
    <section className={`av-card special ${av.kind}`} key={av.seq} aria-live="polite">
      {two && side(0, gage ? av.lost === 0 ? 'dead' : 'winner' : undefined)}
      <div className="av-mid">
        <div className="av-paper">
          <div className="av-kind display">{gage ? `Gage pour ${team ? `l'${sideName(av, players, av.lost ?? 0).replace("É", "é")}` : sideName(av, players, av.lost ?? 0)}` : title}</div>
          <p className={(av.card?.length ?? 0) > 80 ? 'long' : ''}>{av.card}</p>
          {av.timer && <Countdown timer={av.timer} />}
        </div>
        {isVote(av.kind) && <Voters players={players} voted={av.voted} />}
      </div>
      {two && side(1, gage ? av.lost === 1 ? 'dead' : 'winner' : undefined)}
    </section>
  );
}

function Voters({ players, voted }: { players: PlayerPublic[]; voted: string[] }) {
  return <ul className="av-voters">{players.filter((p) => p.connected || voted.includes(p.pid)).map((p) => <li key={p.pid} className={voted.includes(p.pid) ? 'ok' : ''} style={{ borderColor: PLAYER_COLORS[p.color] }}>{p.name}{voted.includes(p.pid) ? ' ✓' : ' …'}</li>)}</ul>;
}

const R = 250;
/** La roue : un quartier par joueur. Elle s'arrête sur celui que la règle a déjà tiré. */
function Wheel({ players, av, cur }: { players: PlayerPublic[]; av: AvPublic; cur?: PlayerPublic }) {
  // les quartiers sont figés pendant le tour, même si quelqu'un se déconnecte
  const [list] = useState(() => { const on = players.filter((p) => p.connected || p.pid === cur?.pid); return on; });
  const g = useRef<SVGGElement>(null), flap = useRef<SVGPathElement>(null);
  // le quartier doré, en dernier : tour spécial
  const n = list.length + (av.cfg.special ? 1 : 0), step = 360 / n, idx = cur ? list.findIndex((p) => p.pid === cur.pid) : n - 1;
  useEffect(() => {
    const el = g.current;
    if (!el || av.step !== 'spin') return;
    const calm = motion.calm;
    const target = (calm ? 0 : 360 * 5) - (idx + 0.5 + (Math.random() - 0.5) * 0.6) * step, dur = SPIN_MS - 500, t0 = performance.now();
    let raf = 0, last = 0;
    const frame = (now: number) => {
      const k = calm ? 1 : Math.min(1, (now - t0) / dur), a = target * (1 - Math.pow(1 - k, 3.2));
      el.setAttribute('transform', `rotate(${a})`);
      const tick = Math.floor(a / Math.max(step, 30));
      if (tick !== last) { last = tick; audio.play('tick', 0, 0.7); if (!calm) flap.current?.animate([{ transform: 'rotate(-20deg)' }, { transform: 'rotate(0)' }], 110); }
      if (k < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const at = (deg: number, r: number) => [Math.sin((deg * Math.PI) / 180) * r, -Math.cos((deg * Math.PI) / 180) * r];
  const done = av.step === 'choose';
  return (
    <section className={`av-wheel ${done ? 'done' : ''}`}>
      <svg viewBox="-280 -290 560 570" role="img" aria-label={done ? `La roue désigne ${cur?.name}` : 'La roue tourne'}>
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
          {av.cfg.special && (() => {
            const [x0, y0] = at((n - 1) * step, R), [x1, y1] = at(n * step, R);
            return (
              <g>
                <path d={`M0 0 L${x0} ${y0} A${R} ${R} 0 ${step > 180 ? 1 : 0} 1 ${x1} ${y1} Z`} fill="#141a3a" stroke="#1a0e06" strokeWidth={4} />
                <g transform={`rotate(${(n - 0.5) * step}) translate(0 ${-R + 22})`}>
                  <text textAnchor="middle" y={8} fontSize={n > 5 ? 19 : 24} fontWeight={700} fill="#ffb347" fontFamily="'Zen Maru Gothic', sans-serif">Spécial</text>
                  <text textAnchor="middle" y={n > 5 ? 82 : 100} fontSize={n > 5 ? 60 : 80} fill="#ffb347" fontFamily="'Reggae One', sans-serif">祭</text>
                </g>
              </g>
            );
          })()}
        </g>
        <circle r={34} fill="#c8102e" stroke="#1a0e06" strokeWidth={4} />
        <text textAnchor="middle" y={12} fontSize={34} fill="#fff6e8" fontFamily="'Reggae One', sans-serif">祭</text>
        <path ref={flap} style={{ transformBox: 'fill-box', transformOrigin: '50% 0' }} d="M-22 -286 L22 -286 L0 -238 Z" fill="#ffb347" stroke="#1a0e06" strokeWidth={4} />
      </svg>
      {done && <Confetti />}
      {done && cur && (
        <div className="av-chosen">
          <LiveCharacter color={cur.color} acc={cur.acc} width={250} />
          <div className="display" style={{ color: PLAYER_COLORS[cur.color] }}>{cur.name}</div>
          <div className="display av-ask">Action ou vérité ?</div>
        </div>
      )}
    </section>
  );
}
