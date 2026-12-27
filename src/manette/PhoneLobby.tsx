import { useState } from 'react';
import type { ClientNet, ClientSnapshot } from '../shared/net/client';
import { ACCESSORIES, COLOR_NAMES, PLAYER_COLORS, type PlayerPublic } from '../shared/protocol';
import { characterDataUrl } from '../shared/art/character';
import { enterGameMode } from './device';
import { AvSetup } from './AvPhone';
import { Absents } from './Absents';

interface Props { net: ClientNet; snap: ClientSnapshot; me: PlayerPublic }

export function PhoneLobby({ net, snap, me }: Props) {
  const isHost = snap.hostPid === net.pid;
  const [game, setGame] = useState<'fosse' | 'av'>('fosse');
  const taken = new Set(snap.players.filter((p) => p.pid !== me.pid).map((p) => p.color));
  const update = (patch: Partial<Pick<PlayerPublic, 'color' | 'acc'>>) =>
    net.setProfile({ name: me.name, color: patch.color ?? me.color, acc: patch.acc ?? me.acc });

  return (
    <main className="screen lobby-phone">
      <section className="me">
        <img className="me-char" src={characterDataUrl({ color: me.color, acc: me.acc, width: 220 })} alt={`Ton personnage : ${COLOR_NAMES[me.color]}, ${ACCESSORIES.find((a) => a.id === me.acc)?.label}`} />
        <div className="me-info">
          <div className="display me-name" style={{ color: PLAYER_COLORS[me.color] }}>{me.name}</div>
          <div className="label">{isHost ? '♛ Tu es l’hôte' : `Salon ${snap.code} · ${snap.players.length} joueur${snap.players.length > 1 ? 's' : ''}`}</div>
        </div>
      </section>

      <section className="pickers">
        <fieldset className="picker">
          <legend className="label">Couleur</legend>
          <div className="swatches">
            {PLAYER_COLORS.map((c, i) => (
              <button key={c} type="button" className={`swatch ${me.color === i ? 'on' : ''}`} style={{ background: c }}
                disabled={taken.has(i)} aria-pressed={me.color === i} aria-label={`${COLOR_NAMES[i]}${taken.has(i) ? ' (prise)' : ''}`}
                onClick={() => update({ color: i })} />
            ))}
          </div>
        </fieldset>
        <fieldset className="picker">
          <legend className="label">Accessoire</legend>
          <div className="accs">
            {ACCESSORIES.map((a) => (
              <button key={a.id} type="button" className={`acc ${me.acc === a.id ? 'on' : ''}`} aria-pressed={me.acc === a.id} onClick={() => update({ acc: a.id })}>
                {a.label}
              </button>
            ))}
          </div>
        </fieldset>
      </section>

      <section className={`lobby-actions ${isHost ? 'host' : ''}`}>
        {isHost ? (
          <>
            <div className="seg" role="group" aria-label="Jeu">
              <button type="button" aria-pressed={game === 'fosse'} onClick={() => setGame('fosse')}>La Fosse</button>
              <button type="button" aria-pressed={game === 'av'} onClick={() => setGame('av')}>Action ou Vérité</button>
            </div>
            {game === 'av' ? <AvSetup net={net} enough={snap.players.filter((p) => p.connected).length > 1} /> : (
              <button className="btn primary big" type="button" onClick={() => { void enterGameMode(); net.hostAction('start'); }}>
                Lancer La Fosse
              </button>
            )}
            <Absents net={net} snap={snap} />
          </>
        ) : (
          <p className="lead small">L’hôte va lancer la partie. Prépare-toi !</p>
        )}
      </section>
    </main>
  );
}
