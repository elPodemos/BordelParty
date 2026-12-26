// Répliques du commentateur : un texte à l'écran et les enregistrements qui vont avec.
// Une mort se dit « Prénom ! » + une vanne + « Et c'est signé… » + « Tueur ! ». Aucune phrase ne genre un joueur.
import type { DeathCause } from '../../shared/protocol';
import data from '../audio/repliques.json';
import { nameClip } from '../audio/voice';

export type LineKind = keyof typeof data.lignes;
export interface Line { text: string; clips: string[] }
export interface Who { name: string; color: number }

const last = new Map<LineKind, number>();
/** Une réplique au hasard, jamais deux fois la même de suite. */
export function line(kind: LineKind): Line {
  const all = data.lignes[kind];
  let i = Math.floor(Math.random() * all.length);
  if (all.length > 1 && i === last.get(kind)) i = (i + 1) % all.length;
  last.set(kind, i);
  return { text: all[i], clips: [`${kind}-${i}`] };
}

const join = (...ls: Line[]): Line => ({ text: ls.map((l) => l.text).join(' '), clips: ls.flatMap((l) => l.clips) });
const who = (w: Who): Line => ({ text: `${w.name} !`, clips: [nameClip(w.name, w.color)] });

export function deathLine(cause: DeathCause, victim: Who, killer: Who | null): Line {
  return killer ? join(who(victim), line(cause), line('credit'), who(killer)) : join(who(victim), line(cause));
}
export const winLine = (w: Who): Line => join(who(w), line('gagne'));
export const streakLine = (w: Who, n: number): Line => join(who(w), line(n >= 3 ? 'serie3' : 'serie2'));
