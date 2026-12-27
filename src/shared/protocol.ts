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

/** playing, paused, ended : La Fosse. av : Action ou Vérité. */
export type Phase = 'lobby' | 'playing' | 'paused' | 'ended' | 'av';

/* ------------------------------------------------------------ Action ou Vérité */

export type CardKind = 'verite' | 'action';
export const AMBIANCES = [
  { id: 'drole', label: 'Drôle' },
  { id: 'trash', label: 'Trash' },
  { id: 'coquin', label: 'Coquin' },
  { id: 'apero', label: 'Apéro' },
  { id: 'nouvelan', label: 'Nouvel An' },
  { id: 'dilemmes', label: 'Dilemmes' },
] as const;
export type Ambiance = (typeof AMBIANCES)[number]['id'];
export const LEVELS = [
  { id: 'soft', label: 'Tranquille' },
  { id: 'mix', label: 'Mélangé' },
  { id: 'ose', label: 'Osé' },
] as const;
export type Level = (typeof LEVELS)[number]['id'];
/** Cartes qu'on peut skipper à chaque tour. */
export const AV_SKIPS = 3;
export const AV_MAX_CARDS = 10;
export const AV_TEXT_MAX = 180;

export interface AvConfig {
  mode: 'perso' | 'auto';  // cartes écrites par les joueurs, ou celles du jeu
  verite: number;          // à écrire par personne (mode perso)
  action: number;
  ambiances: Ambiance[];   // mode auto
  level: Level;            // mode auto
  special: boolean;        // tours de groupe, duo et équipe (cartes du jeu, dans les deux modes)
}

/** Tours spéciaux. qui, prefere : tout le monde vote. duo, duel : deux joueurs. equipe : deux équipes. */
export const SPECIALS = ['qui', 'prefere', 'duo', 'duel', 'equipe'] as const;
export type SpecialKind = (typeof SPECIALS)[number];
export type AvKind = CardKind | SpecialKind;
export const isVote = (k: AvKind | null) => k === 'qui' || k === 'prefere';
/** secs : durée annoncée par la carte. */
export interface AvTimer { secs: number; run: boolean; done: boolean }

/** Ce que tout le monde peut voir. Les cartes à venir et leurs auteurs n'y sont jamais. */
export interface AvPublic {
  cfg: AvConfig;
  /** announce : qui joue ce tour spécial. result : résultat d'un vote. gage : pour les perdants d'un duel. */
  step: 'write' | 'spin' | 'choose' | 'announce' | 'card' | 'result' | 'gage' | 'end';
  seq: number;             // change à chaque étape : un appui en retard est ignoré
  current: string | null;  // null pendant un tour spécial
  kind: AvKind | null;
  card: string | null;
  written: Record<string, Record<CardKind, number>>;
  skips: number;           // skips restants pour ce tour
  avail: Record<CardKind, boolean>; // reste-t-il une carte pour le joueur désigné ?
  left: Record<CardKind, number> | null; // cartes restantes (mode perso)
  sides: string[][];       // duo, duel, equipe : les deux camps
  among: string[];         // qui : les joueurs pour qui on peut voter
  voted: string[];         // qui a déjà voté (jamais pour quoi, avant le résultat)
  tally: Record<string, number> | null; // résultat de « qui » : des nombres, jamais les votants
  camps: string[][] | null; // résultat de « prefere »
  lost: number | null;     // camp perdant (gage)
  timer: AvTimer | null;
}

export const KIND_NAME: Record<AvKind, string> = { verite: 'Vérité', action: 'Action', qui: 'Tout le monde vote', prefere: 'Tu préfères…', duo: 'Duo', duel: 'Duel', equipe: 'Équipes' };
/** « Équipe Soleil », ou le nom du joueur dans un duel. */
export function sideName(av: AvPublic, players: { pid: string; name: string }[], i: number): string {
  if (av.kind === 'equipe') return i ? 'Équipe Lune' : 'Équipe Soleil';
  return players.find((p) => p.pid === av.sides[i]?.[0])?.name ?? '?';
}

/** Qui peut faire avancer ou skipper la carte affichée. Partagé pour que téléphone et écran soient d'accord. */
export function avPlayers(av: AvPublic): string[] {
  if (av.step === 'gage') return av.sides[av.lost ?? 0] ?? [];
  if (av.kind === 'duo' || av.kind === 'duel') return av.sides.flat();
  return av.current ? [av.current] : [];
}
export const canNext = (av: AvPublic, pid: string, isHost: boolean) => isHost || (av.kind !== 'duel' || av.step === 'gage') && avPlayers(av).includes(pid);
/** Les cartes de groupe et d'équipe n'ont pas de joueur désigné : c'est l'hôte qui skippe. */
export const canSkip = (av: AvPublic, pid: string, isHost: boolean) => avPlayers(av).includes(pid) || (isHost && av.step === 'card' && (isVote(av.kind) || av.kind === 'equipe'));

export type AvCommand =
  | { a: 'write'; kind: CardKind; text: string }
  | { a: 'pick'; kind: CardKind; seq: number }
  | { a: 'vote'; v: string; seq: number }   // un pid, ou « 0 » / « 1 » pour un dilemme
  | { a: 'win'; side: number; seq: number } // hôte : camp gagnant d'un duel
  | { a: 'go' | 'next' | 'skip' | 'stop' | 'timer' | 'reveal'; seq: number };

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

/** gone : la place n'existe plus. replaced : la même place vient d'être ouverte sur une autre page. */
export type Refusal = 'full' | 'locked' | 'gone' | 'replaced';

/** Téléphone → écran, canal fiable. */
export type ClientMsg =
  | ({ t: 'hello'; resume?: boolean } & Profile) // resume : reprendre sa place, sans en créer une nouvelle
  | ({ t: 'profile' } & Profile)
  | { t: 'host'; a: HostAction }
  | { t: 'kick'; pid: string } // hôte : retirer un joueur déconnecté
  | { t: 'av'; m: AvCommand | { a: 'start'; cfg: AvConfig } }
  | { t: 'ping'; s: number };

/** Écran → téléphone, canal fiable. */
export type HostMsg =
  | { t: 'state'; phase: Phase; players: PlayerPublic[]; hostPid: string | null; result: RoundResult | null; av: AvPublic | null }
  | { t: 'refused'; reason: Refusal }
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
