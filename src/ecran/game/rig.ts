// Le personnage articulé. Chaque articulation est un ressort : les gestes partent vite, dépassent un peu
// puis se posent. Par-dessus : regard, clignements, petites manies au repos, cheveux et haori qui traînent.
import Phaser from 'phaser';
import type { AccessoryId } from '../../shared/protocol';
import { RIG, RIG_PIECES, RIG_RES, type RigMood, type RigPiece, rigOrigin, rigPieceDataUrl } from '../../shared/art/character';
import type { WeaponId } from './weapons';

export const rigKey = (p: { color: number; acc: string }, piece: RigPiece) => `r${p.color}-${p.acc}-${piece}`;

/** Les textures à charger pour un joueur. */
export function rigTextures(color: number, acc: AccessoryId): Map<string, string> {
  const m = new Map<string, string>();
  for (const piece of RIG_PIECES) m.set(rigKey({ color, acc }, piece), rigPieceDataUrl(piece, color, acc));
  return m;
}

/** Ce que la scène dit au squelette à chaque image. */
export interface RigInput {
  mode: 'idle' | 'walk' | 'punch' | 'dash' | 'air' | 'stun' | 'held' | 'hold' | 'falling' | 'ghost' | 'dead' | 'win' | 'teeter';
  facing: 1 | -1;
  walkT: number;
  speed: number;           // vitesse vers l'avant (px/s) : penche le corps, fait traîner cheveux et haori
  punchK: number;          // 0 → 1 pendant le coup
  vz: number;
  clock: number;
  weapon: WeaponId | null;
  revving: boolean;
  burning: boolean;
  dmg: number;
  /** Ce qu'on regarde, en repère du personnage (x > 0 : devant), -1..1. null : personne. */
  look: { x: number; y: number } | null;
  /** Un adversaire tout près : garde de boxe. */
  guard: boolean;
  /** Un danger mortel tout près. */
  fear: boolean;
}

const D = Math.PI / 180;
const ANGLES = ['legB', 'legF', 'torso', 'head', 'armB', 'armF', 'lean'] as const;
type Joint = (typeof ANGLES)[number];
type Angles = Record<Joint, number>;
/** Raideur (rad/s) et amorti de chaque ressort : le buste est lourd, les bras sont vifs, la tête ballotte. */
const SPRING: Record<Joint, [number, number]> = {
  legB: [30, 0.85], legF: [30, 0.85], torso: [22, 0.7], head: [17, 0.5], armB: [25, 0.55], armF: [27, 0.55], lean: [17, 0.65],
};
type Part = 'coat' | 'armB' | 'legB' | 'legF' | 'torso' | 'hair' | 'head' | 'eyes' | 'wounds' | 'armF';
const OPEN_EYES: RigMood[] = ['calm', 'angry', 'happy', 'scared'];
type Fidget = 'look' | 'stretch' | 'hop' | 'taunt' | 'scratch';
const FIDGETS: Record<Fidget, number> = { look: 1.5, stretch: 1.5, hop: 1.3, taunt: 1.3, scratch: 1.2 };

export class Rig {
  readonly body: Phaser.GameObjects.Container;
  readonly weapon: Phaser.GameObjects.Image;
  /** Décalage du corps pendant un salto (il tourne autour du ventre, pas des pieds). */
  ox = 0;
  oy = 0;
  /** Vient de commencer à narguer : la scène lui fait dire quelque chose. */
  taunted = false;

  private img: Record<Part, Phaser.GameObjects.Image>;
  private a: Angles = { legB: 0, legF: 0, torso: 0, head: 0, armB: 10, armF: -10, lean: 0 };
  private v: Angles = { legB: 0, legF: 0, torso: 0, head: 0, armB: 0, armF: 0, lean: 0 };
  private hair = 0; private hairV = 0;
  private coat = 0; private coatV = 0;
  private sq = 0; private sqV = 0;   // écrasement : >0 aplati, <0 étiré
  private turn = 1;                  // -1..1 : demi-tour progressif
  private flipT = 0; private flipDir = 1;
  private mood: RigMood = 'calm';
  private fist = false;
  private tint: number | null = null;
  private fill = false;
  private ghostLegs = false;
  private blinkT = 1 + Math.random() * 3;
  private talkT = 0;
  private hitN = 0; private wasPunch = false;
  private idleT = 0;
  private fidget: Fidget | null = null; private fidgetT = 0; private nextFidget = 2 + Math.random() * 3;
  private lx = 0; private ly = 0;    // regard lissé
  /** Chacun son rythme : les joueurs ne respirent pas en chœur. */
  private readonly tempo = 0.88 + Math.random() * 0.26;
  private readonly phase = Math.random() * 6;

  constructor(scene: Phaser.Scene, private who: { color: number; acc: string }, private baseScale: number) {
    const mk = (piece: RigPiece, x: number, y: number) => {
      const [ox, oy] = rigOrigin(piece);
      return scene.add.image(x, y, rigKey(who, piece)).setOrigin(ox, oy).setScale(1 / RIG_RES);
    };
    this.img = {
      coat: mk('coat', 0, -86),
      armB: mk('armB', RIG.shoulderB[0], RIG.shoulderB[1]),
      legB: mk('legB', RIG.hipB, RIG.hipY),
      legF: mk('legF', RIG.hipF, RIG.hipY),
      torso: mk('torso', 0, RIG.hipY),
      hair: mk('hair', RIG.neck[0], RIG.neck[1]),
      head: mk('head-calm', RIG.neck[0], RIG.neck[1]),
      eyes: mk('eyes', RIG.neck[0], RIG.neck[1]),
      wounds: mk('wounds', RIG.neck[0], RIG.neck[1]).setAlpha(0),
      armF: mk('armF', RIG.shoulderF[0], RIG.shoulderF[1]),
    };
    this.weapon = scene.add.image(0, 0, 'w-batte').setVisible(false);
    this.body = scene.add.container(0, 0, [...Object.values(this.img), this.weapon]).setScale(baseScale);
  }

  /** Image rémanente : copie de la pose actuelle, silhouette à la couleur donnée, qui s'efface. */
  afterimage(scene: Phaser.Scene, x: number, y: number, color: number, depth: number): void {
    const parts: Phaser.GameObjects.Image[] = [];
    for (const im of [...Object.values(this.img), this.weapon]) {
      if (!im.visible || im === this.img.eyes || im === this.img.wounds) continue;
      parts.push(scene.add.image(im.x, im.y, im.texture.key).setOrigin(im.originX, im.originY)
        .setRotation(im.rotation).setScale(im.scaleX, im.scaleY).setTintFill(color));
    }
    const b = this.body;
    const c = scene.add.container(x + b.x, y + b.y, parts).setScale(b.scaleX, b.scaleY).setRotation(b.rotation)
      .setAlpha(0.5).setDepth(depth).setBlendMode(Phaser.BlendModes.ADD);
    scene.tweens.add({ targets: c, alpha: 0, duration: 240, onComplete: () => c.destroy(true) });
  }

  /** Choc à l'atterrissage (positif) ou étirement au décollage (négatif). */
  squash(v: number): void { this.sqV += v; }

  /** Coup encaissé : la tête part en arrière, le buste suit. front : reçu de face. */
  jolt(power: number, front: boolean): void {
    const s = front ? -1 : 1;
    this.v.head += s * 900 * power;
    this.v.torso += s * 420 * power;
    this.v.armF -= 700 * power; this.v.armB += 700 * power;
    this.hairV -= s * 600 * power;
  }

  /** Salto (double saut). */
  flip(dir: 1 | -1): void { this.flipT = 0.42; this.flipDir = dir; }

  /** La bouche bouge pendant un cri. */
  talk(secs: number): void { this.talkT = secs; }

  setTint(color: number | null, fill = false): void {
    if (this.tint === color && this.fill === fill) return;
    this.tint = color; this.fill = fill;
    for (const im of [...Object.values(this.img), this.weapon]) {
      if (color === null) im.clearTint();
      else if (fill) im.setTintFill(color);
      else im.setTint(color);
    }
  }

  private stepFidget(dt: number, s: RigInput): void {
    const resting = s.mode === 'idle' && !s.guard && !s.fear && !s.burning;
    this.idleT = resting ? this.idleT + dt : 0;
    if (!resting) { this.fidget = null; return; }
    if (this.fidget) {
      this.fidgetT += dt;
      if (this.fidgetT > FIDGETS[this.fidget]) { this.fidget = null; this.nextFidget = this.idleT + 1.5 + Math.random() * 3; }
    } else if (this.idleT > this.nextFidget) {
      const all = Object.keys(FIDGETS) as Fidget[];
      this.fidget = all[Math.floor(Math.random() * all.length)];
      this.fidgetT = 0;
      if (this.fidget === 'taunt') this.taunted = true;
      if (this.fidget === 'hop') this.squash(-2);
    }
    if (this.idleT < dt * 2) this.nextFidget = 1.5 + Math.random() * 3;
  }

  update(dt: number, s: RigInput): void {
    const t = s.clock * this.tempo + this.phase;
    const T: Angles = { legB: 0, legF: 0, torso: 0, head: 0, armB: 10, armF: -10, lean: 0 };
    let mood: RigMood = 'calm', fist = false, stiff = 1, ghostLegs = false;
    let lookX = s.look?.x ?? 0.4, lookY = s.look?.y ?? 0;
    let hop = 0;
    const w = s.weapon;
    const gun = w === 'fusil' || w === 'harpon' || w === 'tronco';
    const tired = Math.min(1, Math.max(0, (s.dmg - 60) / 80)); // amoché : dos voûté, souffle court
    this.stepFidget(dt, s);

    const punching = s.mode === 'punch';
    if (punching && !this.wasPunch) this.hitN++;
    this.wasPunch = punching;

    switch (s.mode) {
      case 'idle': {
        const br = Math.sin(t * (2.6 + tired * 3.4));
        T.armF = -8 + br * (4 + tired * 5); T.armB = 10 - br * (4 + tired * 5); T.head = br * 2 + tired * 9; T.legB = 4; T.legF = -4;
        T.torso = br * 1.2 + tired * 9;
        this.sqV += br * dt * (3 + tired * 5);
        if (s.guard) {
          // garde de boxe : poings levés, on sautille d'un pied sur l'autre
          const b = Math.sin(t * 9);
          T.armF = -92 + b * 7; T.armB = -64 - b * 7; T.legF = -16; T.legB = 16; T.torso = 5 + tired * 6; T.lean = b * 1.5;
          hop = Math.abs(b) * 4; mood = 'angry'; fist = true;
        }
        const k = this.fidget ? this.fidgetT / FIDGETS[this.fidget] : 0, env = Math.sin(Math.min(1, k) * Math.PI);
        switch (this.fidget) {
          case 'look': lookX = k < 0.5 ? -1 : 1; lookY = -0.2; T.head = (k < 0.5 ? -9 : 8) * env; break;
          case 'stretch': T.armF = -136 * env; T.armB = 138 * env; T.torso = -7 * env; T.head = -8 * env; if (env > 0.5) mood = 'blink'; this.sqV -= env * dt * 6; break;
          case 'hop': hop = Math.abs(Math.sin(k * Math.PI * 3)) * 15; T.armF = -45; T.armB = 45; T.legF = -10; T.legB = 10; mood = 'laugh'; break;
          case 'taunt': T.armF = -98 + Math.sin(k * Math.PI * 6) * 20; T.armB = 48; T.lean = 6 * env; T.head = -7; mood = 'laugh'; break;
          case 'scratch': T.armF = -152 + Math.sin(t * 24) * 9; T.head = 10 * env; lookY = -1; break;
        }
        break;
      }
      case 'walk': {
        const sw = Math.sin(s.walkT), run = Math.min(1, Math.abs(s.speed) / 300), amp = 20 + run * 22;
        T.legF = -amp * sw; T.legB = amp * sw;
        T.armF = (amp + 4) * sw - 14; T.armB = -(amp + 4) * sw - 2;
        T.torso = 4 + Math.cos(s.walkT) * 3 + tired * 6; T.lean = 3 + run * 4 + sw * 1.5; T.head = -3 + Math.sin(s.walkT * 2) * 3;
        if (s.guard) mood = 'angry';
        break;
      }
      case 'punch': {
        // armé puis détendu ; on alterne direct du droit, crochet du gauche et coup de pied
        const e = s.punchK < 0.2 ? -1 : 1, kind = w ? 0 : this.hitN % 3;
        mood = 'angry'; fist = true; stiff = 2.1;
        if (kind === 0) { T.armF = e < 0 ? 55 : -96; T.armB = 40; T.torso = e < 0 ? -12 : 15; T.lean = e < 0 ? -6 : 11; T.legF = -26; T.legB = 28; }
        else if (kind === 1) { T.armB = e < 0 ? 70 : -100; T.armF = 35; T.torso = e < 0 ? -10 : 20; T.lean = e < 0 ? -4 : 13; T.legF = 22; T.legB = -24; }
        else { T.legF = e < 0 ? 35 : -104; T.legB = 8; T.torso = e < 0 ? 8 : -16; T.lean = e < 0 ? 5 : -13; T.armF = 40; T.armB = 60; T.head = 10; }
        break;
      }
      case 'dash':
        T.lean = 20; T.torso = 10; T.head = -14; T.armF = 80; T.armB = 95; T.legF = -46; T.legB = 48; mood = 'angry';
        break;
      case 'air':
        if (s.vz > 0) { T.armF = -124; T.armB = 128; T.legF = -52; T.legB = 28; T.head = -6; mood = 'happy'; }
        else { T.armF = -115 + Math.sin(t * 22) * 14; T.armB = 115 - Math.sin(t * 22) * 14; T.legF = -14 + Math.sin(t * 9) * 8; T.legB = 16 - Math.sin(t * 9) * 8; lookY = 0.8; }
        break;
      case 'stun':
        T.lean = Math.sin(t * 13) * 9; T.head = Math.sin(t * 9) * 18; T.torso = Math.sin(t * 9 + 1) * 6;
        T.armF = 40 + Math.sin(t * 13) * 28; T.armB = -30 + Math.sin(t * 15) * 28; T.legF = -12; T.legB = 14; mood = 'dizzy';
        break;
      case 'held':
        T.armF = -120 + Math.sin(t * 31) * 60; T.armB = 120 + Math.sin(t * 27) * 60;
        T.legF = Math.sin(t * 25) * 45; T.legB = -Math.sin(t * 25) * 45; T.head = Math.sin(t * 20) * 12; mood = 'scared'; stiff = 1.5;
        break;
      case 'hold':
        // les bras tremblent sous le poids
        T.armF = -168 + Math.sin(t * 38) * 3; T.armB = 168 + Math.sin(t * 41) * 3; T.legF = -16; T.legB = 18; T.lean = -6 + Math.sin(t * 7) * 3; mood = 'angry';
        break;
      case 'teeter':
        // au bord du vide : grands moulinets
        T.armF = -110 + Math.sin(t * 17) * 70; T.armB = 110 + Math.sin(t * 17 + 1) * 70; T.lean = 6 + Math.sin(t * 8) * 11; T.legF = 12; T.legB = -6; T.head = 8;
        mood = 'scared'; lookX = 0.8; lookY = 1;
        break;
      case 'falling':
        T.armF = -150 + Math.sin(t * 35) * 40; T.armB = 150 + Math.sin(t * 33) * 40;
        T.legF = Math.sin(t * 28) * 40; T.legB = -Math.sin(t * 28) * 40; mood = 'scared'; stiff = 1.5;
        break;
      case 'win': {
        // danse de la victoire : bras au ciel, on saute, puis déhanché
        const beat = t * 9, part = Math.floor(t / 1.1) % 2;
        if (part) { hop = Math.abs(Math.sin(beat)) * 26; T.armF = -132 + Math.sin(beat) * 14; T.armB = 134 + Math.sin(beat) * 14; T.legF = -22; T.legB = 22; }
        else { T.lean = Math.sin(beat) * 11; T.torso = -Math.sin(beat) * 9; T.armF = -75 + Math.sin(beat) * 45; T.armB = 60 + Math.sin(beat) * 55; T.legF = Math.sin(beat) * 16; T.legB = -Math.sin(beat) * 16; }
        T.head = Math.sin(beat) * 9; mood = 'laugh';
        break;
      }
      case 'ghost':
        // yūrei : bras tendus mains pendantes, plus de jambes
        T.armF = -78 + Math.sin(t * 3) * 9; T.armB = -70 + Math.sin(t * 3 + 1) * 9; T.head = Math.sin(t * 2) * 8; T.lean = 6 + Math.sin(t * 1.7) * 4; ghostLegs = true;
        break;
      case 'dead':
        break;
    }
    if (s.fear && (s.mode === 'idle' || s.mode === 'walk')) { mood = 'scared'; if (s.mode === 'idle') { T.armF = -70 + Math.sin(t * 40) * 5; T.armB = -45; T.lean = -7; T.torso = -5; } }
    if (s.burning && s.mode !== 'ghost') {
      T.armF = -120 + Math.sin(t * 26) * 32; T.armB = 124 + Math.sin(t * 24) * 32; mood = 'scared';
    }
    // une arme change la façon de tenir les bras
    if (w && s.mode !== 'stun' && s.mode !== 'win' && s.mode !== 'teeter') {
      if (gun) {
        const recoil = punching && w !== 'tronco' ? (1 - s.punchK) * 34 : 0;
        T.armF = -88 - recoil + (s.revving ? Math.sin(t * 70) * 5 : 0); T.armB = -72 - recoil * 0.6; fist = true;
        if (s.revving) { mood = 'laugh'; T.lean = 8; T.head = Math.sin(t * 60) * 3; }
      } else if (w === 'grenade') {
        if (punching) T.armF = s.punchK < 0.3 ? 150 : -130;
        fist = true;
      } else if (punching) { T.armF = s.punchK < 0.25 ? -175 : -30; fist = true; }
      else if (!this.fidget) { T.armF = s.guard ? -62 + Math.sin(t * 9) * 6 : s.mode === 'walk' ? -30 + Math.sin(s.walkT) * 12 : -24 + Math.sin(t * 2.6) * 3; fist = true; }
    }

    // on se penche avec la vitesse, la tête compense
    if (s.mode === 'walk' || s.mode === 'dash' || s.mode === 'air' || s.mode === 'idle') {
      const lean = Phaser.Math.Clamp(s.speed / 60, -10, 14);
      T.lean += lean; T.head -= lean * 0.6;
    }

    // ressorts, en sous-pas pour rester stables quand l'image rame
    const steps = Math.max(1, Math.ceil(dt / 0.009)), h = dt / steps;
    const drag = Phaser.Math.Clamp(s.speed / 14, -34, 40), rise = Phaser.Math.Clamp(s.vz / 22, -26, 26);
    for (let i = 0; i < steps; i++) {
      for (const n of ANGLES) {
        const [w0, z] = SPRING[n], k = w0 * stiff;
        this.v[n] += ((T[n] - this.a[n]) * k * k - 2 * z * k * this.v[n]) * h;
        this.a[n] += this.v[n] * h;
      }
      this.hairV += ((-drag * 0.45 - this.a.head * 0.5 - this.hair) * 190 - 9 * this.hairV) * h; this.hair += this.hairV * h;
      this.coatV += ((drag + Math.sin(t * 2.2) * 3 - rise * 0.4 - this.coat) * 120 - 7 * this.coatV) * h; this.coat += this.coatV * h;
      this.sqV += (-this.sq * 260 - this.sqV * 13) * h; this.sq += this.sqV * h;
    }
    const a = this.a, i = this.img;
    for (const n of ANGLES) a[n] = Phaser.Math.Clamp(a[n], -230, 230);
    const sq = Phaser.Math.Clamp(this.sq, -0.28, 0.32);

    i.legB.setRotation(a.legB * D);
    i.legF.setRotation(a.legF * D);
    i.torso.setRotation(a.torso * D);
    i.armB.setRotation(a.armB * D);
    i.armF.setRotation(a.armF * D);
    // la tête, les épaules et le haori suivent le buste
    const tr = a.torso * D;
    const att = (x: number, y: number): [number, number] => {
      const dy = y - RIG.hipY;
      return [x * Math.cos(tr) - dy * Math.sin(tr), RIG.hipY + x * Math.sin(tr) + dy * Math.cos(tr)];
    };
    const [hx, hy] = att(RIG.neck[0], RIG.neck[1]), hr = Phaser.Math.Clamp(a.head, -40, 40) * D;
    i.head.setPosition(hx, hy).setRotation(hr);
    i.wounds.setPosition(hx, hy).setRotation(hr).setAlpha(Phaser.Math.Clamp((s.dmg - 45) / 50, 0, 1));
    // les cheveux tournent autour de l'arrière du crâne (24 au-dessus du cou), avec du retard
    i.hair.setPosition(hx + Math.sin(hr) * 24, hy - Math.cos(hr) * 24)
      .setRotation(hr + Phaser.Math.Clamp(this.hair, -24, 24) * D).setScale(1 / RIG_RES, (1 - rise * 0.004) / RIG_RES);
    const [cx, cy] = att(0, -86);
    i.coat.setPosition(cx, cy).setRotation(tr * 0.6 + Phaser.Math.Clamp(this.coat, -45, 62) * D).setScale((1 + Math.abs(rise) * 0.006) / RIG_RES, 1 / RIG_RES);
    const [bx, by] = att(RIG.shoulderB[0], RIG.shoulderB[1]); i.armB.setPosition(bx, by);
    const [fx, fy] = att(RIG.shoulderF[0], RIG.shoulderF[1]); i.armF.setPosition(fx, fy);

    // regard, clignements, bouche qui parle
    this.talkT = Math.max(0, this.talkT - dt);
    if (this.talkT > 0 && mood !== 'dizzy') {
      const open = Math.sin(s.clock * 34) > -0.2;
      if (mood === 'calm' || mood === 'happy' || mood === 'blink') mood = open ? 'laugh' : 'calm';
      else if (mood === 'laugh' && !open) mood = 'blink';
    }
    this.blinkT -= dt;
    if (this.blinkT < 0) {
      if (mood === 'calm' || mood === 'happy') mood = 'blink';
      if (this.blinkT < -0.11) this.blinkT = Math.random() < 0.2 ? 0.12 : 1.4 + Math.random() * 3.2; // parfois deux fois de suite
    }
    const ek = Math.min(1, dt * 14);
    this.lx += (Phaser.Math.Clamp(lookX, -1, 1) - this.lx) * ek;
    this.ly += (Phaser.Math.Clamp(lookY, -1, 1) - this.ly) * ek;
    const px = this.lx * 1.7, py = this.ly * 1.9;
    i.eyes.setVisible(OPEN_EYES.includes(mood)).setRotation(hr)
      .setPosition(hx + px * Math.cos(hr) - py * Math.sin(hr), hy + px * Math.sin(hr) + py * Math.cos(hr));

    if (mood !== this.mood) { this.mood = mood; i.head.setTexture(rigKey(this.who, `head-${mood}`)); }
    if (fist !== this.fist) { this.fist = fist; i.armF.setTexture(rigKey(this.who, fist ? 'fist' : 'armF')); }
    if (ghostLegs !== this.ghostLegs) { this.ghostLegs = ghostLegs; i.legB.setVisible(!ghostLegs); i.legF.setVisible(!ghostLegs); }

    // l'arme dans la main
    this.weapon.setVisible(!!w);
    if (w) {
      const ar = a.armF * D;
      const hx2 = fx - Math.sin(ar) * RIG.armLen, hy2 = fy + Math.cos(ar) * RIG.armLen;
      const dir = 90 + a.armF;                                   // direction du bras (degrés)
      const ang = gun ? dir : w === 'grenade' ? 0 : punching ? dir - 30 : a.armF - 100;
      this.weapon.setPosition(hx2, hy2).setAngle(ang).setOrigin(w === 'grenade' ? 0.5 : 0.12, 0.5).setScale((w === 'grenade' ? 0.8 : 0.78) / this.baseScale);
    }

    // demi-tour en douceur : le corps se « retourne » au lieu de basculer d'un coup
    this.turn += (s.facing - this.turn) * Math.min(1, dt * 24);
    const side = this.turn >= 0 ? 1 : -1, wide = Math.max(0.25, Math.abs(this.turn));
    let rot = a.lean * D * side;
    this.ox = 0; this.oy = -hop * this.baseScale;
    if (this.flipT > 0) {
      this.flipT = Math.max(0, this.flipT - dt);
      const k = 1 - this.flipT / 0.42, spin = (1 - (1 - k) * (1 - k)) * Math.PI * 2 * this.flipDir, c = 72 * this.baseScale;
      rot += spin;
      this.ox = -Math.sin(spin) * c; this.oy += -c + Math.cos(spin) * c;
    }
    this.body.setScale(this.baseScale * (1 + sq * 0.6) * side * wide, this.baseScale * (1 - sq)).setRotation(rot);
  }
}
