import { useEffect, useSyncExternalStore } from 'react';
import { enterGameMode, keepAwake } from './device';
import type { ClientNet } from '../shared/net/client';
import { Join } from './Join';
import { PhoneLobby } from './PhoneLobby';
import { Controller } from './Controller';
import { AvPhone } from './AvPhone';

export function App({ net }: { net: ClientNet }) {
  const snap = useSyncExternalStore(net.subscribe, net.getSnapshot);

  const inGame = snap.status === 'connected';
  useEffect(() => { if (inGame) keepAwake(); }, [inGame]);
  // revenu en pleine partie sans passer par le salon : le premier appui remet le plein écran
  useEffect(() => {
    if (snap.phase !== 'playing') return;
    const go = () => { if (!document.fullscreenElement) void enterGameMode(); };
    document.addEventListener('pointerup', go, { once: true });
    return () => document.removeEventListener('pointerup', go);
  }, [snap.phase]);

  if (snap.status === 'idle') return <Join net={net} />;

  if (snap.status === 'refused' && snap.refused === 'replaced') {
    return (
      <main className="screen center">
        <h1 className="display title">Ouvert ailleurs</h1>
        <p className="lead">Ta place est utilisée sur une autre page. Tu peux fermer celle-ci.</p>
        <button className="btn" type="button" onClick={() => net.retry()}>Continuer ici</button>
      </main>
    );
  }

  if (snap.status === 'refused') {
    return (
      <main className="screen center">
        <h1 className="display title">{snap.refused === 'full' ? 'Salon complet' : 'Partie en cours'}</h1>
        <p className="lead">
          {snap.refused === 'full'
            ? 'Il y a déjà 8 joueurs. Attends que quelqu’un parte.'
            : 'Tu pourras rejoindre dès que la manche sera finie et que tout le monde sera revenu au salon.'}
        </p>
        <button className="btn primary" type="button" onClick={() => net.retry()}>Réessayer</button>
      </main>
    );
  }

  const me = snap.players.find((p) => p.pid === net.pid);
  if (!me) {
    const lost = snap.failures >= 3;
    return (
      <main className="screen center">
        <h1 className="display title">{lost ? 'Salon introuvable' : 'Connexion…'}</h1>
        <p className="lead">
          {lost
            ? `Vérifie le code ${snap.code} et que l’écran du jeu est bien ouvert. On réessaie tout seul.`
            : `On rejoint le salon ${snap.code}.`}
        </p>
        <div className="spinner" aria-hidden="true" />
        {lost && <button className="btn" type="button" onClick={() => net.leave()}>Changer de salon</button>}
      </main>
    );
  }

  return (
    <>
      {snap.phase === 'lobby' ? <PhoneLobby net={net} snap={snap} me={me} /> : snap.phase === 'av' && snap.av ? <AvPhone net={net} snap={snap} av={snap.av} me={me} /> : <Controller net={net} snap={snap} me={me} />}
      {(snap.status === 'reconnecting' || snap.status === 'connecting') && (
        <div className="reconnect" role="status">Connexion perdue… on se reconnecte</div>
      )}
    </>
  );
}
