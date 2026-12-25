import { useEffect, useRef } from 'react';
import Phaser from 'phaser';
import type { HostNet } from '../shared/net/host';
import { FosseScene, WORLD_H, WORLD_W } from './game/FosseScene';
import { Backdrop } from './Backdrop';

export function GameView({ net }: { net: HostNet }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: ref.current!,
      transparent: true, // le décor Matsuri (HTML) reste visible derrière l'arène
      width: WORLD_W,
      height: WORLD_H,
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      fps: { target: 60 },
      scene: [new FosseScene(net)],
      banner: false,
    });
    return () => game.destroy(true);
  }, [net]);

  return (
    <>
      <Backdrop />
      <div ref={ref} className="game-canvas" />
    </>
  );
}
