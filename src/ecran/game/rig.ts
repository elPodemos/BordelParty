// Le personnage articulé : jambes, torse, tête, bras animés séparément (marche, coups, ruée, sauts,
// étourdissement, fantôme…), avec un peu d'écrasement/étirement pour donner du ressort.
import Phaser from 'phaser';
import type { AccessoryId } from '../../shared/protocol';
import { RIG, RIG_PIECES, RIG_RES, type RigPiece, rigOrigin, rigPieceDataUrl } from '../../shared/art/character';
import type { WeaponId } from './weapons';

export const rigKey = (p: { color: number; acc: string }, piece: RigPiece) => `r${p.color}-${p.acc}-${piece}`;

/** Les textures à charger pour un joueur. */
export function rigTextures(color: number, acc: AccessoryId): Map<string, string> {
  const m = new Map<string, string>();
  for (const piece of RIG_PIECES) m.set(rigKey({ color, acc }, piece), rigPieceDataUrl(piece, color, acc));
  return m;
}

export type Mood = 'calm' | 'angry' | 'happy' | 'hurt';

/** Ce que la scène dit au squelette à chaque image. */
export interface RigInput {
  mode: 'idle' | 'walk' | 'punch' | 'dash' | 'air' | 'stun' | 'held' | 'hold' | 'falling' | 'ghost' | 'dead';
  facing: 1 | -1;
  walkT: number;
  speed: number;           // vitesse horizontale vers l'avant (px/s), pour pencher le corps
  punchK: number;          // 0 → 1 pendant le coup
  vz: number;
  clock: number;
  weapon: WeaponId | null;
  revving: boolean;
  burning: boolean;
}

const D = Math.PI / 180;
const ANGLES = ['legB', 'legF', 'torso', 'head', 'armB', 'armF', 'lean'] as const;
type Angles = Record<(typeof ANGLES)[number], number>;

export class Rig {
  readonly body: Phaser.GameObjects.Container;
  readonly weapon: Phaser.GameObjects.Image;
  private img: Record<'legB' | 'legF' | 'torso' | 'head' | 'armB' | 'armF', Phaser.GameObjects.Image>;
  private a: Angles = { legB: 0, legF: 0, torso: 0, head: 0, armB: 10, armF: -10, lean: 0 };
  private sq = 0;           // écrasement : >0 aplati, <0 étiré ; revient à 0 comme un ressort
  private sqV = 0;
  private mood: Mood = 'calm';
  private fist = false;
  private tint: number | null = null;
  private fill = false;
  private ghostLegs = false;

  constructor(scene: Phaser.Scene, private who: { color: number; acc: string }, private baseScale: number) {
    const mk = (piece: RigPiece) => {
      const [ox, oy] = rigOrigin(piece);
      return scene.add.image(0, 0, rigKey(who, piece)).setOrigin(ox, oy).setScale(1 / RIG_RES);
    };
    this.img = {
      armB: mk('armB').setPosition(RIG.shoulderB[0], RIG.shoulderB[1]),
      legB: mk('legB').setPosition(RIG.hipB, RIG.hipY),
      legF: mk('legF').setPosition(RIG.hipF, RIG.hipY),
      torso: mk('torso').setPosition(0, RIG.hipY),
      head: mk('head-calm').setPosition(RIG.neck[0], RIG.neck[1]),
      armF: mk('armF').setPosition(RIG.shoulderF[0], RIG.shoulderF[1]),
    };
    this.weapon = scene.add.image(0, 0, 'w-batte').setVisible(false);
    const i = this.img;
    this.body = scene.add.container(0, 0, [i.armB, i.legB, i.legF, i.torso, i.head, i.armF, this.weapon]).setScale(baseScale);
  }

  /** Image rémanente : copie de la pose actuelle, silhouette à la couleur donnée, qui s'efface. */
  afterimage(scene: Phaser.Scene, x: number, y: number, color: number, depth: number): void {
    const parts: Phaser.GameObjects.Image[] = [];
    for (const im of [this.img.armB, this.img.legB, this.img.legF, this.img.torso, this.img.head, this.img.armF, this.weapon]) {
      if (!im.visible) continue;
      parts.push(scene.add.image(im.x, im.y, im.texture.key).setOrigin(im.originX, im.originY)
        .setRotation(im.rotation).setScale(im.scaleX, im.scaleY).setTintFill(color));
    }
    const b = this.body;
    const c = scene.add.container(x, y + b.y, parts).setScale(b.scaleX, b.scaleY).setRotation(b.rotation)
      .setAlpha(0.5).setDepth(depth).setBlendMode(Phaser.BlendModes.ADD);
    scene.tweens.add({ targets: c, alpha: 0, duration: 240, onComplete: () => c.destroy(true) });
  }

  /** Choc à l'atterrissage (positif) ou étirement au décollage (négatif). */
  squash(v: number): void { this.sqV += v; }

  setTint(color: number | null, fill = false): void {
    if (this.tint === color && this.fill === fill) return;
    this.tint = color; this.fill = fill;
    for (const im of [...Object.values(this.img), this.weapon]) {
      if (color === null) im.clearTint();
      else if (fill) im.setTintFill(color);
      else im.setTint(color);
    }
  }

  update(dt: number, s: RigInput): void {
    const t = s.clock, k = Math.min(1, dt * 18);
    const T: Angles = { legB: 0, legF: 0, torso: 0, head: 0, armB: 10, armF: -10, lean: 0 };
    let mood: Mood = 'calm', fist = false, snap = false, ghostLegs = false;
    const w = s.weapon;
    const gun = w === 'fusil' || w === 'harpon' || w === 'tronco';

    switch (s.mode) {
      case 'idle': {
        const br = Math.sin(t * 2.6);
        T.armF = -8 + br * 4; T.armB = 10 - br * 4; T.head = br * 2; T.legB = 3; T.legF = -3;
        if (this.sqV === 0 && Math.abs(this.sq) < 0.02) this.sq = br * 0.018;
        break;
      }
      case 'walk': {
        const sw = Math.sin(s.walkT);
        T.legF = -32 * sw; T.legB = 32 * sw;
        T.armF = 30 * sw - 6; T.armB = -30 * sw + 6;
        T.torso = 4; T.lean = 5; T.head = Math.sin(s.walkT * 2) * 2;
        break;
      }
      case 'punch': {
        // armé puis détendu, buste qui suit
        const e = s.punchK < 0.25 ? -s.punchK / 0.25 : Math.min(1, (s.punchK - 0.25) / 0.2);
        T.armF = e < 0 ? 40 * -e : -96; T.armB = 40; T.torso = e < 0 ? -8 : 12; T.lean = e < 0 ? -4 : 8;
        T.legF = -22; T.legB = 24; mood = 'angry'; fist = true; snap = true;
        break;
      }
      case 'dash':
        T.lean = 18; T.torso = 8; T.armF = 75; T.armB = 85; T.legF = -40; T.legB = 42; mood = 'angry';
        break;
      case 'air':
        if (s.vz > 0) { T.armF = -140; T.armB = 140; T.legF = -45; T.legB = 25; mood = 'happy'; }
        else { T.armF = -100; T.armB = 100; T.legF = -12 + Math.sin(t * 9) * 8; T.legB = 14 - Math.sin(t * 9) * 8; }
        break;
      case 'stun':
        T.lean = Math.sin(t * 16) * 7; T.head = Math.sin(t * 11) * 14;
        T.armF = 50 + Math.sin(t * 13) * 25; T.armB = -40 + Math.sin(t * 15) * 25; T.legF = -10; T.legB = 12; mood = 'hurt';
        break;
      case 'held':
        T.armF = -120 + Math.sin(t * 31) * 60; T.armB = 120 + Math.sin(t * 27) * 60;
        T.legF = Math.sin(t * 25) * 45; T.legB = -Math.sin(t * 25) * 45; T.head = Math.sin(t * 20) * 12; mood = 'hurt'; snap = true;
        break;
      case 'hold':
        T.armF = -168; T.armB = 168; T.legF = -14; T.legB = 16; T.lean = -6; mood = 'angry';
        break;
      case 'falling':
        T.armF = -150 + Math.sin(t * 35) * 40; T.armB = 150 + Math.sin(t * 33) * 40;
        T.legF = Math.sin(t * 28) * 40; T.legB = -Math.sin(t * 28) * 40; mood = 'hurt'; snap = true;
        break;
      case 'ghost':
        // yūrei : bras tendus mains pendantes, plus de jambes
        T.armF = -78 + Math.sin(t * 3) * 6; T.armB = -70 + Math.sin(t * 3 + 1) * 6; T.head = Math.sin(t * 2) * 6; T.lean = 6; ghostLegs = true;
        break;
      case 'dead':
        break;
    }
    if (s.burning && s.mode !== 'ghost') {
      T.armF = -150 + Math.sin(t * 26) * 35; T.armB = 150 + Math.sin(t * 24) * 35; mood = 'hurt';
    }
    // une arme change la façon de tenir les bras
    if (w && (s.mode === 'idle' || s.mode === 'walk' || s.mode === 'punch' || s.mode === 'dash' || s.mode === 'air')) {
      if (gun) {
        const recoil = s.mode === 'punch' && w !== 'tronco' ? (1 - s.punchK) * 28 : 0;
        T.armF = -88 - recoil + (s.revving ? Math.sin(t * 70) * 3 : 0); T.armB = -72 - recoil * 0.6; fist = true;
      } else if (w === 'grenade') {
        if (s.mode === 'punch') T.armF = s.punchK < 0.3 ? 150 : -130;
        fist = true;
      } else if (s.mode === 'punch') {
        T.armF = s.punchK < 0.25 ? -175 : -40; fist = true;
      } else { T.armF = -24; fist = true; }
    }

    // mouvement secondaire : on se penche avec la vitesse, la tête traîne un peu derrière
    if (s.mode === 'walk' || s.mode === 'dash' || s.mode === 'air' || s.mode === 'idle') {
      const lean = Phaser.Math.Clamp(s.speed / 60, -10, 14);
      T.lean += lean; T.head -= lean * 0.6;
    }
    const kk = snap ? Math.min(1, dt * 40) : k;
    for (const n of ANGLES) this.a[n] += (T[n] - this.a[n]) * kk;

    // ressort d'écrasement
    this.sqV += (-this.sq * 260 - this.sqV * 16) * dt;
    this.sq += this.sqV * dt;
    if (Math.abs(this.sq) < 0.002 && Math.abs(this.sqV) < 0.02) this.sqV = 0;
    const sq = Phaser.Math.Clamp(this.sq, -0.25, 0.3);

    const a = this.a, i = this.img;
    i.legB.setRotation(a.legB * D);
    i.legF.setRotation(a.legF * D);
    i.torso.setRotation(a.torso * D);
    i.armB.setRotation(a.armB * D);
    i.armF.setRotation(a.armF * D);
    i.head.setRotation(a.head * D);
    // la tête et les épaules suivent le buste
    const tr = a.torso * D;
    const att = (x: number, y: number) => {
      const dx = x, dy = y - RIG.hipY;
      return [dx * Math.cos(tr) - dy * Math.sin(tr), RIG.hipY + dx * Math.sin(tr) + dy * Math.cos(tr)];
    };
    const [hx, hy] = att(RIG.neck[0], RIG.neck[1]); i.head.setPosition(hx, hy);
    const [bx, by] = att(RIG.shoulderB[0], RIG.shoulderB[1]); i.armB.setPosition(bx, by);
    const [fx, fy] = att(RIG.shoulderF[0], RIG.shoulderF[1]); i.armF.setPosition(fx, fy);

    if (mood !== this.mood) { this.mood = mood; i.head.setTexture(rigKey(this.who, `head-${mood}`)); }
    if (fist !== this.fist) { this.fist = fist; i.armF.setTexture(rigKey(this.who, fist ? 'fist' : 'armF')); }
    if (ghostLegs !== this.ghostLegs) { this.ghostLegs = ghostLegs; i.legB.setVisible(!ghostLegs); i.legF.setVisible(!ghostLegs); }

    // l'arme dans la main
    this.weapon.setVisible(!!w);
    if (w) {
      const ar = a.armF * D;
      const hx2 = fx - Math.sin(ar) * RIG.armLen, hy2 = fy + Math.cos(ar) * RIG.armLen;
      const dir = 90 + a.armF;                                   // direction du bras (degrés)
      const ang = gun ? dir : w === 'grenade' ? 0 : s.mode === 'punch' ? dir - 30 : a.armF - 100;
      this.weapon.setPosition(hx2, hy2).setAngle(ang).setOrigin(w === 'grenade' ? 0.5 : 0.12, 0.5).setScale((w === 'grenade' ? 0.8 : 0.78) / this.baseScale);
    }

    this.body.setScale(this.baseScale * (1 + sq * 0.6) * s.facing, this.baseScale * (1 - sq)).setRotation(a.lean * D * s.facing);
  }
}
