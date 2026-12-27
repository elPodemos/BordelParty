// Hôte : retirer quelqu'un qui est parti pour de bon. Les autres reviennent avec leur QR code, affiché à l'écran.
import type { ClientNet, ClientSnapshot } from '../shared/net/client';

export function Absents({ net, snap }: { net: ClientNet; snap: ClientSnapshot }) {
  if (snap.hostPid !== net.pid) return null;
  return <>{snap.players.filter((p) => !p.connected).map((p) => (
    <button key={p.pid} className="btn quiet" type="button" onClick={() => { if (confirm(`Retirer ${p.name} de la partie ?`)) net.kick(p.pid); }}>Retirer {p.name}</button>
  ))}</>;
}
