import { useEffect, useSyncExternalStore } from 'react';
import type { HostNet } from '../shared/net/host';
import { Lobby } from './Lobby';
import { GameView } from './GameView';
import { AvView } from './av/AvView';
import { Results } from './Results';
import { SoundBar } from './SoundBar';
import { audio } from './audio/engine';
import { voice } from './audio/voice';

export function App({ net }: { net: HostNet }) {
  const snap = useSyncExternalStore(net.subscribe, net.getSnapshot);
  // En partie, c'est la scène qui choisit la musique (combat, mort subite).
  useEffect(() => {
    if (snap.phase !== 'playing') { audio.music('lobby'); audio.stopLoops(); }
    if (snap.phase === 'lobby' || snap.phase === 'paused') voice.stop();
  }, [snap.phase]);

  if (snap.phase === 'lobby') return <><Lobby snap={snap} /><SoundBar /></>;

  if (snap.phase === 'av' && snap.av) return <><AvView snap={snap} av={snap.av} /><SoundBar /></>;

  const missing = snap.players.filter((p) => !p.connected);
  const host = snap.players.find((p) => p.pid === snap.hostPid);
  return (
    <div className="game-wrap">
      <GameView net={net} />
      <SoundBar />
      {missing.length > 0 && (
        <div className="banner" role="status">
          {missing.map((p) => p.name).join(', ')} {missing.length > 1 ? 'sont déconnectés' : 'est déconnecté'} : rescanne le QR pour revenir.
          {snap.phase === 'playing' && host ? ` ${host.name} peut mettre en pause.` : ''}
        </div>
      )}
      {snap.phase === 'ended' && snap.result && <Results result={snap.result} players={snap.players} hostName={host?.name ?? null} />}
      {snap.phase === 'paused' && (
        <div className="pause-screen">
          <div className="display pause-title">Pause</div>
          <div className="pause-sub">{host ? `${host.name} (l'hôte) peut reprendre ou revenir au salon depuis son téléphone.` : "En attente de l'hôte."}</div>
          <div className="pause-code">Salon <strong>{snap.code}</strong></div>
        </div>
      )}
    </div>
  );
}
