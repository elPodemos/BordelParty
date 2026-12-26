import { useEffect, useRef } from 'react';
import Phaser from 'phaser';
import type { HostNet } from '../shared/net/host';
import { FosseScene, VIEW_H, VIEW_W } from './game/FosseScene';
import { HudScene } from './game/hud';

export function GameView({ net }: { net: HostNet }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: ref.current!,
      backgroundColor: '#07050d',
      width: VIEW_W,
      height: VIEW_H,
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      fps: { target: 60 },
      // l'interface est créée en premier (l'arène s'en sert), puis passe au premier plan
      scene: [new HudScene(), new FosseScene(net)],
      banner: false,
    });
    return () => game.destroy(true);
  }, [net]);

  return <div ref={ref} className="game-canvas" />;
}
