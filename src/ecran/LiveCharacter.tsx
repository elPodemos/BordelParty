// Personnage du salon et des résultats : il respire, cligne des yeux et change parfois de pose.
import { useEffect, useState } from 'react';
import { type CharacterOptions, characterDataUrl } from '../shared/art/character';

type Look = Pick<CharacterOptions, 'pose' | 'mood'>;
const REST: Look = { pose: 'idle' };
const BLINK: Look = { pose: 'idle', mood: 'blink' };
/** [allure, durée en ms] */
const ANTICS: [Look, number][] = [
  [{ pose: 'jump' }, 420], [{ pose: 'punch' }, 380], [{ pose: 'idle', mood: 'laugh' }, 1100], [{ pose: 'jump', mood: 'laugh' }, 420],
];

interface Props extends Pick<CharacterOptions, 'color' | 'acc'> { width: number; className?: string; mode?: 'lobby' | 'winner' | 'dead' }

export function LiveCharacter({ color, acc, width, className = '', mode = 'lobby' }: Props) {
  const [look, setLook] = useState<Look>(mode === 'winner' ? { pose: 'jump', mood: 'laugh' } : mode === 'dead' ? { pose: 'idle', mood: 'dizzy' } : { pose: 'jump' });
  useEffect(() => {
    if (mode === 'dead' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let id = 0;
    const show = (l: Look, ms: number, then: () => void) => { setLook(l); id = window.setTimeout(then, ms); };
    const rest = () => show(REST, 900 + Math.random() * 2600, () => {
      if (Math.random() < 0.65) show(BLINK, 120, rest);
      else { const [l, ms] = ANTICS[Math.floor(Math.random() * ANTICS.length)]; show(l, ms, rest); }
    });
    const dance = () => show({ pose: 'jump', mood: 'laugh' }, 420, () => show({ pose: 'punch', mood: 'laugh' }, 300, () => show({ pose: 'idle', mood: 'laugh' }, 260, dance)));
    if (mode === 'winner') dance(); else id = window.setTimeout(rest, 420);
    return () => clearTimeout(id);
  }, [mode]);
  return (
    <img className={`live live-${mode} pose-${look.pose} ${className}`} src={characterDataUrl({ color, acc, width, ...look })} alt=""
      width={width} height={Math.round(width * 1.08)} style={{ animationDelay: `${-(color * 0.37)}s` }} />
  );
}
