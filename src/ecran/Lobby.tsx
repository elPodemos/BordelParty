import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import type { HostSnapshot } from '../shared/net/host';
import { MAX_PLAYERS, PLAYER_COLORS } from '../shared/protocol';
import { LiveCharacter } from './LiveCharacter';
import { SeatQr } from './Rejoin';
import { Backdrop } from './Backdrop';

export function Lobby({ snap }: { snap: HostSnapshot }) {
  const joinUrl = useMemo(() => (snap.code ? new URL(`manette.html?c=${snap.code}`, location.href).toString() : ''), [snap.code]);
  const [qr, setQr] = useState('');
  useEffect(() => {
    if (!joinUrl) return;
    QRCode.toDataURL(joinUrl, { width: 360, margin: 1, color: { dark: '#141a3a', light: '#fff6e8' } }).then(setQr).catch(() => setQr(''));
  }, [joinUrl]);

  const local = ['localhost', '127.0.0.1', '::1'].includes(location.hostname);
  const host = snap.players.find((p) => p.pid === snap.hostPid);
  const slots = Array.from({ length: MAX_PLAYERS }, (_, i) => snap.players[i]);

  return (
    <div className="lobby">
      <Backdrop />
      <div className="lobby-inner">
        <header className="lobby-head">
          <h1 className="display brand">BordelParty</h1>
          <div className="lobby-game">
            <span className="label">Au programme</span>
            <span className="display">La Fosse · Action ou Vérité</span>
          </div>
        </header>

        <section className="join panel" aria-label="Rejoindre la partie">
          <div className="label">Scanne pour jouer</div>
          {qr ? <img className="qr" src={qr} alt={`QR code pour rejoindre le salon ${snap.code}`} /> : <div className="qr qr-empty" />}
          <div className="label">ou va sur le site et tape le code</div>
          <div className="display code">{snap.code || '····'}</div>
          <div className={`net-state ${snap.status}`}>
            {snap.status === 'ready' ? 'Salon ouvert' : snap.status === 'connecting' ? 'Ouverture du salon…' : 'Connexion perdue, nouvel essai…'}
          </div>
          {local && <div className="warn">Ouvre cette page avec l'adresse réseau (Network) du terminal, sinon les téléphones ne pourront pas venir.</div>}
        </section>

        <section className="roster" aria-label="Joueurs">
          <div className="roster-head">
            <span className="label">Joueurs</span>
            <span className="count">{snap.players.length} / {MAX_PLAYERS}</span>
          </div>
          <ul className="slots">
            {slots.map((p, i) => (
              <li key={p ? p.pid : `vide-${i}`} className={`slot ${p ? 'filled' : 'empty'} ${p && !p.connected ? 'gone' : ''}`}
                style={p ? { borderColor: PLAYER_COLORS[p.color] } : undefined}>
                {p ? (
                  <>
                    {p.connected ? <LiveCharacter className="slot-char" color={p.color} acc={p.acc} width={150} /> : <SeatQr className="slot-qr" code={snap.code} player={p} />}
                    <div className="slot-name">
                      {p.pid === snap.hostPid && <span className="crown" title="Hôte" aria-label="Hôte">♛</span>}
                      {p.name}
                    </div>
                    {!p.connected && <div className="slot-tag">Scanne pour revenir</div>}
                  </>
                ) : (
                  <div className="slot-wait">En attente</div>
                )}
              </li>
            ))}
          </ul>
          <div className="lobby-hint">
            {host
              ? <>C'est <strong>{host.name}</strong>, l'hôte, qui choisit le jeu et lance depuis son téléphone.</>
              : 'Le premier téléphone connecté devient l’hôte et lance la partie.'}
          </div>
        </section>
      </div>
      <p className="credits">
        Musiques : « Hot Springs Town » par Kistol (CC0) · « Taiko drums » par jobro (CC-BY 3.0) ·
        « Blackmoor Ninjas » par Matthew Pablo (CC-BY 3.0) — OpenGameArt.org · Voix : Supertonic 3 (Supertone)
      </p>
    </div>
  );
}
