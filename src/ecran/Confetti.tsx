import { useState } from 'react';
import { PLAYER_COLORS } from '../shared/protocol';

/** Une salve de confettis, une seule fois à l'affichage. */
export function Confetti({ n = 60 }: { n?: number }) {
  const [bits] = useState(() => Array.from({ length: n }, (_, i) => ({
    left: `${Math.random() * 100}%`, background: PLAYER_COLORS[i % PLAYER_COLORS.length], animationDelay: `${Math.random() * 0.5}s`,
    animationDuration: `${1.8 + Math.random() * 1.6}s`, '--dx': `${Math.random() * 240 - 120}px`, '--r': `${Math.random() * 1400 - 700}deg`,
  })));
  return <div className="confetti" aria-hidden="true">{bits.map((style, i) => <i key={i} style={style} />)}</div>;
}
