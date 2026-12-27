// Action ou Vérité sur le téléphone : réglages de l'hôte, écriture des cartes, choix, suivant.
import { useState } from 'react';
import type { ClientNet, ClientSnapshot } from '../shared/net/client';
import { AMBIANCES, AV_MAX_CARDS, LEVELS, AV_TEXT_MAX, KIND_NAME, avPlayers, canNext, canSkip, isVote, sideName, type AvCommand, type AvConfig, type AvPublic, type CardKind, PLAYER_COLORS, type PlayerPublic } from '../shared/protocol';
import { keepAwake } from './device';
import { Absents } from './Absents';

const NAME: Record<CardKind, string> = { verite: 'Vérité', action: 'Action' };
const CFG_KEY = 'bp-av-cfg';

function loadConfig(): AvConfig {
  const def: AvConfig = { mode: 'perso', verite: 3, action: 3, ambiances: ['drole'], level: 'mix', special: true };
  try { return { ...def, ...(JSON.parse(localStorage.getItem(CFG_KEY) ?? '{}') as Partial<AvConfig>) }; } catch { return def; }
}

/** Réglages, dans le salon (hôte seulement). */
export function AvSetup({ net, enough }: { net: ClientNet; enough: boolean }) {
  const [cfg, setCfg] = useState(loadConfig);
  const change = (p: Partial<AvConfig>) => { const c = { ...cfg, ...p }; setCfg(c); localStorage.setItem(CFG_KEY, JSON.stringify(c)); };
  const themes = cfg.mode === 'auto' || cfg.special; // les tours spéciaux piochent aussi dans les ambiances
  const written = cfg.mode === 'auto' || cfg.verite + cfg.action > 0;
  const ok = written && (!themes || cfg.ambiances.length > 0);
  return (
    <div className="av-setup">
      <div className="seg" role="group" aria-label="Mode">
        <button type="button" aria-pressed={cfg.mode === 'perso'} onClick={() => change({ mode: 'perso' })}>On écrit les cartes</button>
        <button type="button" aria-pressed={cfg.mode === 'auto'} onClick={() => change({ mode: 'auto' })}>Cartes du jeu</button>
      </div>
      {cfg.mode === 'perso' && (['verite', 'action'] as const).map((k) => (
        <div className="stepper" key={k}>
          <span>{NAME[k]}s par personne</span>
          <button type="button" aria-label={`Moins de ${NAME[k]}s`} disabled={cfg[k] <= 0} onClick={() => change({ [k]: cfg[k] - 1 })}>−</button>
          <output>{cfg[k]}</output>
          <button type="button" aria-label={`Plus de ${NAME[k]}s`} disabled={cfg[k] >= AV_MAX_CARDS} onClick={() => change({ [k]: cfg[k] + 1 })}>+</button>
        </div>
      ))}
      <button type="button" role="switch" aria-checked={cfg.special} className="av-switch" onClick={() => change({ special: !cfg.special })}>
        <span>Tours spéciaux<small>votes, duos et équipes, tous les 3 à 8 tours</small></span><i aria-hidden="true" />
      </button>
      {themes && (
        <>
        {cfg.mode === 'perso' && <p className="lead small">Thèmes des tours spéciaux :</p>}
        <div className="accs" role="group" aria-label="Ambiances">
          {AMBIANCES.map((a) => {
            const on = cfg.ambiances.includes(a.id);
            return <button key={a.id} type="button" className={`acc ${on ? 'on' : ''}`} aria-pressed={on}
              onClick={() => change({ ambiances: on ? cfg.ambiances.filter((x) => x !== a.id) : [...cfg.ambiances, a.id] })}>{a.label}</button>;
          })}
        </div>
        <div className="seg" role="group" aria-label="Niveau">
          {LEVELS.map((l) => <button key={l.id} type="button" aria-pressed={cfg.level === l.id} onClick={() => change({ level: l.id })}>{l.label}</button>)}
        </div>
        {cfg.ambiances.includes('apero') && <p className="lead small">Apéro : les gorgées, c'est avec ou sans alcool.</p>}
        </>
      )}
      <button className="btn primary big" type="button" disabled={!ok || !enough} onClick={() => { keepAwake(); net.av({ a: 'start', cfg }); }}>Lancer Action ou Vérité</button>
      {!enough && <p className="lead small">Il faut être au moins deux.</p>}
      {!ok && <p className="lead small">{written ? 'Choisis au moins une ambiance.' : 'Il faut au moins une carte par personne.'}</p>}
    </div>
  );
}

/** Une carte à écrire. L'envoi est définitif, d'où la relecture dans le champ. */
function Writer({ net, kinds }: { net: ClientNet; kinds: CardKind[] }) {
  const [want, setKind] = useState<CardKind>(kinds[0]);
  const [text, setText] = useState('');
  const kind = kinds.includes(want) ? want : kinds[0];
  const send = () => { if (text.trim() && net.av({ a: 'write', kind, text })) setText(''); };
  return (
    <form className="av-write" onSubmit={(e) => { e.preventDefault(); send(); }}>
      {kinds.length > 1 && (
        <div className="seg" role="group" aria-label="Type de carte">
          {kinds.map((k) => <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)}>{NAME[k]}</button>)}
        </div>
      )}
      <label htmlFor="av-text">{kind === 'verite' ? 'Écris une question (vérité)' : 'Écris un défi (action)'}</label>
      <textarea id="av-text" rows={3} maxLength={AV_TEXT_MAX} value={text} onChange={(e) => setText(e.target.value)}
        placeholder={kind === 'verite' ? 'Quel est ton pire… ?' : 'Imite…'} />
      <div className="av-send"><span>{text.length} / {AV_TEXT_MAX}</span><button className="btn primary" type="submit" disabled={!text.trim()}>Envoyer la carte</button></div>
    </form>
  );
}

function TimerButton({ net, av }: { net: ClientNet; av: AvPublic }) {
  const t = av.timer;
  if (!t) return null;
  return <button className="btn av-timer" type="button" onClick={() => net.av({ a: 'timer', seq: av.seq })}>{t.run ? 'Arrêter le chrono' : t.done ? 'Relancer le chrono' : `Démarrer le chrono (${t.secs} s)`}</button>;
}

/** Votes, duos, duels, équipes et gages. */
function Special({ net, snap, av, isHost }: { net: ClientNet; snap: ClientSnapshot; av: AvPublic; isHost: boolean }) {
  const [vote, setVote] = useState<string | null>(null);
  const act = (a: 'next' | 'skip' | 'reveal') => { net.av({ a, seq: av.seq } as AvCommand); };
  const send = (v: string) => { if (net.av({ a: 'vote', v, seq: av.seq })) setVote(v); };
  const player = (pid: string) => snap.players.find((p) => p.pid === pid);
  const voting = av.step === 'card' && isVote(av.kind), versus = av.step === 'card' && (av.kind === 'duel' || av.kind === 'equipe');
  const names = avPlayers(av).map((pid) => player(pid)?.name).filter(Boolean).join(' et ');
  const missing = snap.players.filter((p) => p.connected && !av.voted.includes(p.pid));
  const next = av.step !== 'card' || av.kind === 'duo' ? canNext(av, net.pid, isHost) && (av.step !== 'result' || isHost) : false;
  return (
    <section>
      <h1 className="display title">{av.step === 'gage' ? `Gage pour ${av.kind === 'equipe' ? `l'${sideName(av, snap.players, av.lost ?? 0).replace("É", "é")}` : names}` : av.kind && KIND_NAME[av.kind]}</h1>
      {av.step === 'result' ? <p className="lead">Le résultat est à l'écran.</p> : av.kind === 'prefere' ? null : <p className="lead av-text">{av.card}</p>}
      {voting && av.kind === 'qui' && (
        <div className="av-votes" role="group" aria-label="Ton vote">
          {av.among.map((pid) => player(pid)).map((p) => p && (
            <button key={p.pid} type="button" aria-pressed={vote === p.pid} onClick={() => send(p.pid)}><span className="dot" style={{ background: PLAYER_COLORS[p.color] }} />{p.name}</button>
          ))}
        </div>
      )}
      {voting && av.kind === 'prefere' && (
        <div className="av-choice pref" role="group" aria-label="Ton choix">
          {av.card?.split(' | ').map((t, i) => <button key={t} type="button" className={i ? 'verite' : 'action'} aria-pressed={vote === String(i)} onClick={() => send(String(i))}>{t}</button>)}
        </div>
      )}
      {voting && <p className="lead small">{vote ? `C'est noté. On attend ${missing.map((p) => p.name).join(', ') || 'le résultat'}.` : av.kind === 'qui' ? 'Vote anonyme : seul le nombre de voix s\'affiche.' : 'Les deux camps s\'afficheront à l\'écran.'}</p>}
      {canNext(av, net.pid, isHost) && <TimerButton net={net} av={av} />}
      {versus && isHost && (
        <>
          <p className="lead small">Le groupe décide. Qui gagne ?</p>
          <div className="pause-actions">
            {[0, 1].map((i) => <button key={i} className="btn primary" type="button" onClick={() => net.av({ a: 'win', side: i, seq: av.seq })}>{sideName(av, snap.players, i)}</button>)}
            <button className="btn" type="button" onClick={() => act('next')}>Égalité</button>
          </div>
        </>
      )}
      <div className="pause-actions">
        {next && <button className="btn primary big" type="button" onClick={() => act('next')}>Suivant</button>}
        {av.step !== 'result' && canSkip(av, net.pid, isHost) && <button className="btn" type="button" disabled={av.skips <= 0} onClick={() => act('skip')}>{av.skips > 0 ? `Skip (${av.skips})` : 'Plus de skip'}</button>}
        {voting && isHost && av.voted.length > 0 && <button className="btn" type="button" onClick={() => act('reveal')}>Révéler sans attendre</button>}
      </div>
    </section>
  );
}

export function AvPhone({ net, snap, av, me }: { net: ClientNet; snap: ClientSnapshot; av: AvPublic; me: PlayerPublic }) {
  const isHost = snap.hostPid === net.pid, mine = av.current === net.pid;
  const cur = snap.players.find((p) => p.pid === av.current);
  const [adding, setAdding] = useState(false);
  const w = av.written[net.pid] ?? { verite: 0, action: 0 };
  const todo = (['verite', 'action'] as const).filter((k) => w[k] < av.cfg[k]);
  const act = (a: 'go' | 'next' | 'skip' | 'stop') => { net.av({ a, seq: av.seq }); };
  const waiting = snap.players.filter((p) => { const x = av.written[p.pid]; return p.connected && (x?.verite ?? 0) + (x?.action ?? 0) < av.cfg.verite + av.cfg.action; });
  const cards = av.left ? av.left.verite + av.left.action : 0;

  return (
    <main className="screen av-phone">
      <header><span className="dot" style={{ background: PLAYER_COLORS[me.color] }} /><strong>{me.name}</strong><span className="label">Action ou Vérité</span></header>

      {av.step === 'write' && (
        <section>
          {todo.length ? (
            <>
              <p className="lead">Encore {todo.map((k) => { const n = av.cfg[k] - w[k]; return `${n} ${NAME[k].toLowerCase()}${n > 1 ? 's' : ''}`; }).join(' et ')} à écrire. C'est anonyme.</p>
              <Writer net={net} kinds={todo} />
            </>
          ) : (
            <>
              <h1 className="display title">C'est tout bon !</h1>
              <p className="lead">{waiting.length ? `On attend ${waiting.map((p) => p.name).join(', ')}.` : 'Tout le monde a fini.'}</p>
            </>
          )}
          {isHost && <button className={`btn ${waiting.length ? '' : 'primary big'}`} type="button" disabled={!cards} onClick={() => act('go')}>{waiting.length ? 'Lancer sans attendre' : 'Lancer la roue'}</button>}
        </section>
      )}

      {av.step === 'spin' && <section><h1 className="display title">La roue tourne…</h1><p className="lead">Regarde l'écran.</p></section>}

      {av.step === 'choose' && (
        <section>
          {mine ? (
            <>
              <h1 className="display title">C'est à toi !</h1>
              <div className="av-choice">
                {(['action', 'verite'] as const).map((k) => (
                  <button key={k} type="button" className={`display ${k}`} disabled={!av.avail[k]} onClick={() => { net.av({ a: 'pick', kind: k, seq: av.seq }); }}>
                    {NAME[k]}{!av.avail[k] && <small>plus de carte</small>}
                  </button>
                ))}
              </div>
            </>
          ) : <><h1 className="display title">{cur?.name} choisit</h1><p className="lead">Action ou vérité ?</p></>}
        </section>
      )}

      {av.step === 'announce' && <section><h1 className="display title">{av.kind && KIND_NAME[av.kind]}</h1><p className="lead">{
        isVote(av.kind) ? 'Prépare-toi à voter.' : av.sides.flat().includes(net.pid) ? av.kind === 'equipe' ? `Tu es dans l'${sideName(av, snap.players, av.sides[0].includes(net.pid) ? 0 : 1).replace("É", "é")} !` : 'Tu joues ce tour !' : 'Regarde l\'écran.'
      }</p></section>}

      {(av.step === 'gage' || av.step === 'result' || (av.step === 'card' && av.kind !== 'verite' && av.kind !== 'action')) && <Special key={av.seq} net={net} snap={snap} av={av} isHost={isHost} />}

      {av.step === 'card' && (av.kind === 'verite' || av.kind === 'action') && (
        <section>
          <h1 className="display title">{NAME[av.kind]}{mine ? '' : ` pour ${cur?.name}`}</h1>
          <p className="lead av-text">{av.card}</p>
          {(mine || isHost) && <TimerButton net={net} av={av} />}
          {(mine || isHost) && (
            <div className="pause-actions">
              <button className="btn primary big" type="button" onClick={() => act('next')}>Suivant</button>
              {mine && <button className="btn" type="button" disabled={av.skips <= 0} onClick={() => act('skip')}>{av.skips > 0 ? `Skip (${av.skips})` : 'Plus de skip'}</button>}
            </div>
          )}
        </section>
      )}

      {av.step === 'end' && (
        <section>
          <h1 className="display title">C'est fini !</h1>
          <p className="lead">{isHost ? 'On remet ça ?' : 'L’hôte choisit la suite.'}</p>
          {isHost && (
            <div className="pause-actions">
              <button className="btn primary big" type="button" onClick={() => net.av({ a: 'start', cfg: av.cfg })}>Rejouer</button>
              <button className="btn" type="button" onClick={() => net.hostAction('lobby')}>Retour au salon</button>
            </div>
          )}
        </section>
      )}

      {(av.step === 'write' || av.step === 'end') && <footer><Absents net={net} snap={snap} /></footer>}

      {av.step !== 'write' && av.step !== 'end' && (
        <footer>
          {av.cfg.mode === 'perso' && (adding ? (
            <><Writer net={net} kinds={['verite', 'action']} /><button className="btn quiet" type="button" onClick={() => setAdding(false)}>Fermer</button></>
          ) : <button className="btn quiet" type="button" onClick={() => setAdding(true)}>Ajouter une carte</button>)}
          {isHost && !mine && av.step === 'choose' && <button className="btn quiet" type="button" onClick={() => act('next')}>Passer {cur?.name}</button>}
          {isHost && av.step !== 'spin' && <button className="btn quiet" type="button" onClick={() => act('stop')}>Arrêter la partie</button>}
          <Absents net={net} snap={snap} />
        </footer>
      )}
    </main>
  );
}
