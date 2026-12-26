// Tout ce que l'écran et les téléphones se disent passe par ces types.

export const MAX_PLAYERS = 8;

export const PLAYER_COLORS = ['#ff4d6d', '#ffd166', '#06d6a0', '#4cc9f0', '#c77dff', '#ff8c42', '#9aa3c0', '#fff6e8'] as const;
export const COLOR_NAMES = ['Rouge', 'Jaune', 'Vert', 'Bleu', 'Violet', 'Orange', 'Gris', 'Blanc'] as const;

export const ACCESSORIES = [
  { id: 'aucun', label: 'Aucun' },
  { id: 'kitsune', label: 'Masque kitsune' },
  { id: 'hachimaki', label: 'Hachimaki' },
  { id: 'sugegasa', label: 'Chapeau de paille' },
  { id: 'oni', label: 'Masque oni' },
  { id: 'fleurs', label: 'Couronne de fleurs' },
  { id: 'tengu', label: 'Masque tengu' },
  { id: 'eventail', label: 'Éventail' },
  { id: 'lanterne', label: 'Lanterne' },
] as const;
export type AccessoryId = (typeof ACCESSORIES)[number]['id'];

export function isAccessory(v: unknown): v is AccessoryId {
  return ACCESSORIES.some((a) => a.id === v);
}

export type Phase = 'lobby' | 'playing' | 'paused' | 'ended';

export interface PlayerPublic {
  pid: string;
  name: string;
  color: number; // index dans PLAYER_COLORS
  acc: AccessoryId;
  connected: boolean;
  ghost: boolean; // mort pendant la manche en cours : il joue en fantôme
  weapon: string | null; // arme en main, affichée sur la manette (ex. « Poêle · 7 »)
}

export interface RoundResult {
  winner: string | null; // pid du dernier survivant (null : tout le monde est mort)
  solo: boolean;
  duration: number; // secondes
  ranking: { pid: string; kills: number; cause: DeathCause | null }[]; // du gagnant au premier mort
}

export type DeathCause = 'chute' | 'scie' | 'presse' | 'trappe' | 'tronconneuse' | 'fusil' | 'grenade' | 'noyade'
  | 'hache' | 'pics' | 'bambou' | 'feu' | 'ebouillante';

export interface Profile {
  name: string;
  color: number;
  acc: AccessoryId;
}

export type HostAction = 'start' | 'pause' | 'resume' | 'lobby';

/** Téléphone → écran, canal fiable. */
export type ClientMsg =
  | ({ t: 'hello' } & Profile)
  | ({ t: 'profile' } & Profile)
  | { t: 'host'; a: HostAction }
  | { t: 'ping'; s: number };

/** Écran → téléphone, canal fiable. */
export type HostMsg =
  | { t: 'state'; phase: Phase; players: PlayerPublic[]; hostPid: string | null; result: RoundResult | null }
  | { t: 'refused'; reason: 'full' | 'locked' }
  | { t: 'pong'; s: number };

/** Téléphone → écran, canal rapide (paquets perdus non renvoyés). q = numéro de séquence. */
export interface InputMsg {
  t: 'i';
  q: number;
  x: number; // joystick -1..1
  y: number; // joystick -1..1 (positif = bas)
  b: number; // boutons, voir BTN
}

export const BTN = { punch: 1, dash: 2, interact: 4, jump: 8 } as const;

export function cleanName(v: unknown): string {
  const s = typeof v === 'string' ? v : '';
  return s.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12) || 'Anonyme';
}

/** Comment on est mort, pour les écrans de résultats. */
export const CAUSE_LABELS: Record<DeathCause, string> = {
  chute: 'Chute dans la fosse',
  scie: 'Découpe à la scie',
  presse: 'Écrasement sous la presse',
  trappe: 'Chute dans la trappe',
  tronconneuse: 'Découpe à la tronçonneuse',
  fusil: 'Coup de fusil à bout portant',
  grenade: 'Explosion de grenade',
  noyade: 'Noyade (et carpes affamées)',
  hache: 'Découpe à la hache-pendule',
  pics: 'Brochette sur le mur de pics',
  bambou: 'Écrasement sous un bambou',
  feu: 'Carbonisation',
  ebouillante: 'Cuisson aux sources chaudes',
};
