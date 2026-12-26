// Le sang et les morceaux. Les flaques restent sur l'estrade jusqu'à la fin de la manche.
import Phaser from 'phaser';
import { DEPTH, WORLD_H, WORLD_W, groundAt, isFloor } from './geometry';

const BLOOD = 0xd8001f;
const BLOOD_DARK = 0x7a0016;
const MAX_PIECES = 90;

interface Piece {
  img: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  vr: number;
  falling: boolean;
  trail: number;
  drip: number;    // gouttes semées en vol
  spurt: number;   // secondes de jet de sang par saccades (le cœur bat encore)
}

const MAX_POOLS = 36;

export class Gore {
  private decals: Phaser.GameObjects.RenderTexture;
  private brush: Phaser.GameObjects.Graphics;
  private spray: Phaser.GameObjects.Particles.ParticleEmitter;
  private pieces: Piece[] = [];
  private pools: Phaser.GameObjects.Ellipse[] = [];
  private jet: Phaser.GameObjects.Particles.ParticleEmitter;

  constructor(private scene: Phaser.Scene) {
    if (!scene.textures.exists('blood-drop')) {
      const g = scene.make.graphics({}, false);
      g.fillStyle(0xffffff).fillCircle(5, 5, 5);
      g.generateTexture('blood-drop', 10, 10);
      g.destroy();
    }
    this.decals = scene.add.renderTexture(0, 0, WORLD_W, WORLD_H).setOrigin(0).setDepth(DEPTH.decals);
    this.brush = scene.make.graphics({}, false);
    this.spray = scene.add.particles(0, 0, 'blood-drop', {
      speed: { min: 120, max: 520 },
      angle: { min: 200, max: 340 },
      gravityY: 1100,
      lifespan: { min: 380, max: 820 },
      scale: { start: 0.9, end: 0.25 },
      tint: [BLOOD, BLOOD_DARK, 0xff2a3c],
      emitting: false,
    }).setDepth(DEPTH.overlay - 1);
    // jets artériels : fins, rapides, vers le haut
    this.jet = scene.add.particles(0, 0, 'blood-drop', {
      speed: { min: 380, max: 760 }, angle: { min: 245, max: 295 }, gravityY: 1400,
      lifespan: { min: 500, max: 900 }, scale: { start: 0.75, end: 0.3 },
      tint: [BLOOD, 0xff2a3c, BLOOD_DARK], emitting: false,
    }).setDepth(DEPTH.overlay - 1);
  }

  /** Jet de sang par saccades pendant quelques secondes, à un endroit fixe (cou d'un corps tranché…). */
  fountain(x: number, y: number, secs = 1.6): void {
    let beats = Math.round(secs / 0.32);
    const ev = this.scene.time.addEvent({ delay: 320, repeat: beats, callback: () => {
      this.jet.explode(10 + Math.round(beats * 1.5), x + (Math.random() - 0.5) * 8, y);
      if (isFloor(x, y + 90)) this.splat(x + (Math.random() - 0.5) * 70, y + 70 + Math.random() * 30, 6 + Math.random() * 6);
      beats--;
    } });
    this.timers.push(ev);
  }

  /** Grande flaque qui s'étale lentement sous un corps. */
  pool(x: number, y: number, size: number): void {
    if (!isFloor(x, y)) return;
    const h = groundAt(x, y).h;
    if (this.pools.length >= MAX_POOLS) this.pools.shift()!.destroy();
    const e = this.scene.add.ellipse(x, y - h, size * 2, size * 0.84, BLOOD_DARK, 0.9).setDepth(DEPTH.decals + 0.2).setScale(0.2);
    const shine = this.scene.add.ellipse(x - size * 0.3, y - h - size * 0.12, size * 0.6, size * 0.14, 0xff6a7a, 0.35).setDepth(DEPTH.decals + 0.25).setScale(0.2);
    this.scene.tweens.add({ targets: [e, shine], scale: 1, duration: 3500, ease: 'Sine.easeOut' });
    this.pools.push(e, shine);
  }

  private timers: Phaser.Time.TimerEvent[] = [];

  reset(): void {
    for (const t of this.timers) t.remove();
    this.timers = [];
    for (const p of this.pools) p.destroy();
    this.pools = [];
    this.decals.clear();
    for (const p of this.pieces) { p.img.destroy(); p.shadow.destroy(); }
    this.pieces = [];
  }

  /** Gerbe de sang qui retombe en gouttelettes. */
  burst(x: number, y: number, count: number): void {
    this.spray.explode(count, x, y);
  }

  /** Flaque sur l'estrade (ignorée au-dessus du vide). */
  splat(x: number, y: number, size: number, seed = Math.random()): void {
    const g = this.brush;
    g.clear();
    let s = seed * 9973;
    const rnd = () => { s = (s * 16807) % 2147483647; return (s % 10000) / 10000; };
    const blob = (cx: number, cy: number, rx: number, ry: number, col: number) => {
      if (isFloor(cx, cy)) g.fillStyle(col, 0.92).fillEllipse(cx, cy - groundAt(cx, cy).h, rx * 2, ry * 2);
    };
    blob(x, y, size, size * 0.42, BLOOD);
    for (let i = 0; i < 10; i++) {
      const a = rnd() * Math.PI * 2, d = size * (0.6 + rnd() * 1.1);
      blob(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.42, size * (0.1 + rnd() * 0.22), size * (0.05 + rnd() * 0.1), BLOOD);
    }
    for (let i = 0; i < 3; i++) {
      const a = rnd() * Math.PI * 2, d = size * rnd() * 0.5;
      blob(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.42, size * (0.25 + rnd() * 0.3), size * (0.1 + rnd() * 0.12), BLOOD_DARK);
    }
    this.decals.draw(g, 0, 0);
  }

  /** Lance un morceau de corps. vz : vitesse verticale (vers le haut). */
  piece(texture: string, x: number, y: number, z: number, vx: number, vy: number, vz: number, scale = 0.62): void {
    if (!this.scene.textures.exists(texture)) return;
    if (this.pieces.length >= MAX_PIECES) {
      const old = this.pieces.shift()!;
      old.img.destroy(); old.shadow.destroy();
    }
    const shadow = this.scene.add.ellipse(x, y, 34, 9, 0x000000, 0.3).setDepth(DEPTH.decals + 0.5);
    const img = this.scene.add.image(x, y - z, texture).setScale(scale * 0.5).setRotation(Math.random() * 6.28);
    this.pieces.push({ img, shadow, x, y, z, vx, vy, vz, vr: (Math.random() - 0.5) * 22, falling: false, trail: 0, drip: 0, spurt: 1.4 });
  }

  update(dt: number): void {
    for (const p of this.pieces) {
      if (p.falling) {
        p.vz -= 1800 * dt;
        p.z += p.vz * dt;
        p.x += p.vx * dt;
        p.img.setPosition(p.x, p.y - p.z).setRotation(p.img.rotation + p.vr * dt);
        p.img.setAlpha(Math.max(0, p.img.alpha - dt * 0.9));
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const floor = isFloor(p.x, p.y);
      const gh = floor ? groundAt(p.x, p.y).h : -Infinity;
      if (p.z > gh || p.vz > 0) {
        p.vz -= 1800 * dt;
        p.z = Math.max(gh, p.z + p.vz * dt);
        p.img.setRotation(p.img.rotation + p.vr * dt);
        // le morceau saigne en vol
        p.drip -= dt;
        if (p.drip <= 0) { p.drip = 0.03; this.spray.explode(2, p.x, p.y - p.z); }
      }
      // le cœur bat encore quelques instants : jets par saccades
      if (p.spurt > 0) {
        const before = Math.floor(p.spurt / 0.35);
        p.spurt -= dt;
        if (Math.floor(p.spurt / 0.35) !== before) this.jet.explode(6, p.x, p.y - p.z - 6);
      }
      if (!floor && p.z <= 0) {
        // dans le vide ou dans l'eau : le morceau disparaît vers le bas
        p.falling = true;
        p.shadow.setVisible(false);
        p.img.setDepth(isFloor(p.x, p.y + 60) ? DEPTH.behind : DEPTH.actors + p.y);
        continue;
      }
      if (p.z === gh) {
        if (p.vz < -260) { p.vz = -p.vz * 0.32; p.vr *= 0.6; this.splat(p.x, p.y, 9); }
        else p.vz = 0;
        const fr = Math.pow(0.02, dt);
        p.vx *= fr; p.vy *= fr; p.vr *= fr;
        // traînée de sang tant que ça glisse
        p.trail += Math.hypot(p.vx, p.vy) * dt;
        if (p.trail > 16) { p.trail = 0; this.splat(p.x, p.y, 4); }
      }
      p.shadow.setPosition(p.x, p.y - gh).setScale(1 - Math.min(p.z - gh, 200) / 300);
      p.img.setPosition(p.x, p.y - p.z - 8).setDepth(DEPTH.actors + p.y - 1);
    }
  }
}
