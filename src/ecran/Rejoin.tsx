// Le QR code personnel d'un joueur déconnecté : il lui rend sa place, même depuis un autre navigateur ou un autre téléphone.
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { HostSnapshot } from '../shared/net/host';
import { PLAYER_COLORS, type PlayerPublic } from '../shared/protocol';

export function SeatQr({ code, player, className = '' }: { code: string; player: PlayerPublic; className?: string }) {
  const [qr, setQr] = useState('');
  useEffect(() => {
    // l'identité est après le # : elle n'est jamais envoyée au serveur du site
    const url = new URL(`manette.html?c=${code}#moi=${player.pid}`, location.href).toString();
    QRCode.toDataURL(url, { width: 400, margin: 2, errorCorrectionLevel: 'L', color: { dark: '#141a3a', light: '#fff6e8' } }).then(setQr).catch(() => setQr(''));
  }, [code, player.pid]);
  return qr ? <img className={className} src={qr} alt={`QR code pour rendre sa place à ${player.name}`} /> : null;
}

const MAX = 4;
/** En partie : les absents dans les coins, deux de chaque côté. En haut dans La Fosse, où le bas affiche les joueurs. */
export function Rejoin({ snap, top = false }: { snap: HostSnapshot; top?: boolean }) {
  const gone = snap.players.filter((p) => !p.connected);
  if (!gone.length) return null;
  const card = (p: PlayerPublic) => (
    <li key={p.pid} style={{ borderColor: PLAYER_COLORS[p.color] }}>
      <SeatQr code={snap.code} player={p} />
      <strong style={{ color: PLAYER_COLORS[p.color] }}>{p.name}</strong>
      <span>Scanne pour revenir</span>
    </li>
  );
  const more = gone.length - MAX;
  return (
    <div className={`rejoin ${top ? 'top' : ''}`} role="status">
      <ul>{gone.slice(0, 2).map(card)}</ul>
      <ul>{gone.slice(2, MAX).map(card)}{more > 0 && <li className="more">+{more}</li>}</ul>
    </div>
  );
}
