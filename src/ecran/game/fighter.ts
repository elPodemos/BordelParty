import type Phaser from 'phaser';
import type { AccessoryId, DeathCause } from '../../shared/protocol';
import type { Sfx } from '../audio/engine';
import type { WeaponId } from './weapons';
import type { Rig } from './rig';

export type FighterState = 'alive' | 'falling' | 'dead' | 'ghost';

export interface Fighter {
  pid: string;
  name: string;
  color: number;
  acc: AccessoryId;
  state: FighterState;

  x: number; y: number; z: number; vz: number;
  kvx: number; kvy: number;  // élan (ruée, coups reçus, lancers)
  facing: 1 | -1;
  prevB: number;

  dmg: number;               // pourcentage : plus il est haut, plus on vole loin
  stun: number;
  dashCd: number; punchCd: number; punchT: number; walkT: number;
  dashHit: Set<string>;
  airJump: boolean;          // double saut encore disponible (sert aussi à se rattraper au bord du vide)
  lastKill: number; streak: number;
  lastHit: { pid: string; t: number } | null;

  holding: Fighter | null;
  heldBy: Fighter | null;
  grabT: number;
  escape: number;

  fallT: number;
  fallCause: DeathCause;
  fallHole: boolean;         // tombe dans une trappe (plutôt que dans le vide)

  deadT: number;
  diedAt: number;
  cause: DeathCause | null;
  kills: number;
  ghostCd: number;
  flash: number;

  weapon: WeaponId | null;
  ammo: number;              // utilisations restantes (secondes d'essence pour la tronçonneuse)
  revving: boolean;          // tronçonneuse en marche
  weaponCd: number;
  burn: number;              // en feu (secondes restantes)

  root: Phaser.GameObjects.Container;
  shadow: Phaser.GameObjects.Ellipse;
  rig: Rig;
  label: Phaser.GameObjects.Text;
  veil: Phaser.GameObjects.Graphics; // bandeau triangulaire et flammes du fantôme
}

export interface KillInfo { cause: DeathCause; killer?: string | null; dirX?: number; dirY?: number }

export interface Arena {
  readonly fighters: Iterable<Fighter>;
  readonly clock: number;
  readonly sudden: boolean;
  kill(f: Fighter, info: KillInfo): void;
  startFall(f: Fighter, cause: DeathCause, hole: boolean): void;
  shake(intensity: number, ms?: number): void;
  popText(x: number, y: number, text: string, color?: string): void;
  announce(text: string): void;
  /** Bruitage, placé à gauche ou à droite selon x. */
  sfx(name: Sfx, x?: number, vol?: number): void;
  /** Projection par un piège. by : joueur à qui attribuer un éventuel kill. */
  knock(f: Fighter, dx: number, dy: number, dmg: number, base: number, by?: string | null, vz?: number): void;
  bleed(x: number, y: number, n: number): void;
  ignite(f: Fighter, secs: number, by?: string | null): void;
  /** Éclair de lumière dans la nuit. */
  flash(x: number, y: number, r: number, d?: number): void;
}
