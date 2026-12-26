// L'ambiance de la nuit de fête : ciel étoilé et lune autour du sanctuaire flottant, lanternes célestes,
// lucioles, nappes de brouillard, pétales portés par le vent, feux d'artifice au loin.
import Phaser from 'phaser';
import { DEPTH, WORLD_H, WORLD_TOP, WORLD_W, isFloor } from './geometry';
import type { LightSource } from './lighting';

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

function makeTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists('sky-lantern')) {
    const g = scene.make.graphics({}, false);
    g.fillStyle(0xff8c3a).fillRoundedRect(4, 2, 24, 32, 8);
    g.fillStyle(0xffd38a).fillRoundedRect(8, 6, 16, 22, 6);
    g.fillStyle(0x7a2a10).fillRect(8, 32, 16, 4);
    g.generateTexture('sky-lantern', 32, 38);
    g.destroy();
  }
  if (!scene.textures.exists('star')) {
    const g = scene.make.graphics({}, false);
    g.fillStyle(0xffffff).fillCircle(4, 4, 1.6);
    g.fillStyle(0xffffff, 0.35).fillCircle(4, 4, 4);
    g.generateTexture('star', 8, 8);
    g.destroy();
  }
}

interface SkyLantern { img: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image; t: number; life: number; vx: number; vy: number }
interface Star { img: Phaser.GameObjects.Image; p: number }

export class Ambience {
  private lanterns: SkyLantern[] = [];
  private stars: Star[] = [];
  private spawnT = 0;
  private fwT = 4;
  private time = 0;

  constructor(private scene: Phaser.Scene, high: boolean) {
    makeTextures(scene);
    this.sky(high);
    this.fireflies(high);
    this.fog(high);
    this.petals();
  }

  /** Le vide autour du sanctuaire : un ciel de nuit violet, étoiles, lune et nuages. */
  private sky(high: boolean): void {
    const s = this.scene;
    const L = -500, T = WORLD_TOP - 400, W = WORLD_W + 1000, H = WORLD_H - WORLD_TOP + 900;
    const g = s.add.graphics().setDepth(DEPTH.abyss + 0.1);
    // dégradé vertical en bandes (violet en haut, rouge braise tout en bas)
    const bands = 24;
    for (let i = 0; i < bands; i++) {
      const k = i / (bands - 1);
      const c = Phaser.Display.Color.Interpolate.ColorWithColor(
        Phaser.Display.Color.ValueToColor(0x1a0f3a), Phaser.Display.Color.ValueToColor(0x2a0718), 100, Math.round(k * 100));
      g.fillStyle(Phaser.Display.Color.GetColor(c.r, c.g, c.b), 0.9).fillRect(L, T + (H / bands) * i, W, H / bands + 2);
    }
    for (let i = 0; i < (high ? 260 : 120); i++) {
      const x = rnd(L, L + W), y = rnd(T, T + H);
      if (isFloor(x, y) || isFloor(x, y + 60)) continue;
      const img = s.add.image(x, y, 'star').setScale(rnd(0.5, 1.4)).setDepth(DEPTH.abyss + 0.2).setBlendMode(Phaser.BlendModes.ADD);
      this.stars.push({ img, p: Math.random() * 10 });
    }
    // la lune, énorme, en haut à droite
    const mx = WORLD_W - 120, my = WORLD_TOP + 60;
    s.add.image(mx, my, 'glow').setScale(9).setTint(0xffe2a8).setAlpha(0.35).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.abyss + 0.3);
    const m = s.add.graphics().setDepth(DEPTH.abyss + 0.35);
    m.fillStyle(0xfff1c8).fillCircle(mx, my, 150);
    m.fillStyle(0xf0d9a0, 0.6).fillCircle(mx - 40, my + 30, 34).fillCircle(mx + 50, my - 40, 22).fillCircle(mx + 20, my + 70, 18);
    m.fillStyle(0xc8102e, 0.12).fillCircle(mx, my, 150); // lune rousse, nuit de sang
    // nuages qui dérivent devant la lune et dans le vide
    for (let i = 0; i < 9; i++) {
      const c = s.add.image(rnd(L, L + W), rnd(T, T + H), 'puff').setScale(rnd(6, 12), rnd(2, 3.5)).setTint(0x3a2a6a)
        .setAlpha(rnd(0.25, 0.45)).setDepth(DEPTH.abyss + 0.4);
      s.tweens.add({ targets: c, x: c.x + rnd(300, 700), duration: rnd(40000, 80000), yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
  }

  /** Lucioles dans le bosquet, sur l'île, le long de la rivière et autour de l'onsen. */
  private fireflies(high: boolean): void {
    const zones = [[560, 1240, 1000, 1480], [130, 470, 420, 1360], [380, 300, 600, 1500], [1900, 1250, 2400, 1500], [600, 540, 2200, 640]];
    for (const [x0, y0, x1, y1] of zones) {
      this.scene.add.particles(0, 0, 'glow', {
        x: { min: x0, max: x1 }, y: { min: y0 - 60, max: y1 - 40 },
        speedX: { min: -25, max: 25 }, speedY: { min: -25, max: 15 },
        lifespan: { min: 2500, max: 5000 }, scale: { min: 0.05, max: 0.11 },
        alpha: { onEmit: () => 0, onUpdate: (_p: unknown, _k: string, t: number) => Math.sin(t * Math.PI) * (0.6 + 0.4 * Math.sin(t * 40)) },
        tint: [0xd9ff7a, 0xfff27a, 0xa8ffcf], blendMode: Phaser.BlendModes.ADD, frequency: high ? 160 : 400,
      }).setDepth(DEPTH.overlay - 45);
    }
  }

  /** Nappes de brouillard au ras du sol et dans le vide. */
  private fog(high: boolean): void {
    this.scene.add.particles(0, 0, 'puff', {
      x: { min: -300, max: WORLD_W + 300 }, y: { min: 0, max: WORLD_H },
      speedX: { min: 8, max: 24 }, speedY: { min: -4, max: 4 },
      lifespan: 16000, scaleX: { min: 5, max: 9 }, scaleY: { min: 1.6, max: 2.6 },
      alpha: { onEmit: () => 0, onUpdate: (_p: unknown, _k: string, t: number) => Math.sin(t * Math.PI) * 0.09 },
      tint: [0xb9a8ff, 0x8f7ad0, 0xffc2d6], frequency: high ? 380 : 900,
    }).setDepth(DEPTH.decals + 0.6);
  }

  /** Pétales de cerisier portés par le vent sur toute l'arène. */
  private petals(): void {
    this.scene.add.particles(0, 0, 'ember', {
      x: { min: -200, max: WORLD_W }, y: { min: WORLD_TOP, max: WORLD_H - 200 },
      speedX: { min: 30, max: 80 }, speedY: { min: 15, max: 45 }, lifespan: 7000,
      scale: { min: 0.5, max: 0.9 }, rotate: { start: 0, end: 540 },
      alpha: { onEmit: () => 0, onUpdate: (_p: unknown, _k: string, t: number) => Math.min(1, t * 6, (1 - t) * 4) * 0.85 },
      tint: [0xffb7c5, 0xff9ab0, 0xffd1dc], frequency: 140,
    }).setDepth(DEPTH.overlay - 42);
  }

  /** Lanternes qui montent depuis le vide (elles grossissent en approchant). Rend leurs lumières. */
  update(dt: number, lights: LightSource[]): void {
    const s = this.scene;
    this.spawnT -= dt;
    if (this.spawnT <= 0 && this.lanterns.length < 14) {
      this.spawnT = rnd(1.2, 2.6);
      let x = 0, y = 0;
      for (let i = 0; i < 10; i++) {
        x = rnd(-200, WORLD_W + 200); y = rnd(WORLD_TOP, WORLD_H + 100);
        if (!isFloor(x, y) && !isFloor(x, y + 80)) break;
      }
      const glow = s.add.image(x, y, 'glow').setTint(0xff9a3a).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.abyss + 1.5);
      const img = s.add.image(x, y, 'sky-lantern').setDepth(DEPTH.abyss + 1.6);
      this.lanterns.push({ img, glow, t: 0, life: rnd(14, 22), vx: rnd(-6, 10), vy: rnd(-26, -12) });
    }
    for (const l of this.lanterns) {
      l.t += dt;
      const k = l.t / l.life;
      const sc = 0.35 + k * 0.9;
      const a = Math.min(1, l.t * 0.8, (l.life - l.t) * 0.8);
      l.img.x += (l.vx + Math.sin(l.t * 0.8) * 6) * dt; l.img.y += l.vy * dt;
      l.img.setScale(sc).setAlpha(a);
      l.glow.setPosition(l.img.x, l.img.y).setScale(sc * 1.6).setAlpha(a * (0.5 + 0.1 * Math.sin(l.t * 6)));
      lights.push({ x: l.img.x, y: l.img.y, r: 60 * sc, a: a * 0.6 });
    }
    for (const l of this.lanterns) if (l.t >= l.life) { l.img.destroy(); l.glow.destroy(); }
    this.lanterns = this.lanterns.filter((l) => l.t < l.life);

    this.time += dt;
    for (const st of this.stars) st.img.setAlpha(0.45 + 0.55 * Math.abs(Math.sin(this.time * (0.6 + (st.p % 1)) + st.p)));

    // feux d'artifice au loin, dans le ciel derrière le temple
    this.fwT -= dt;
    if (this.fwT <= 0) {
      this.fwT = rnd(2.5, 6);
      const x = rnd(200, WORLD_W - 200), y = rnd(WORLD_TOP - 150, WORLD_TOP + 60);
      const col = [0xff3b6b, 0xffd166, 0x7fd4ff, 0xb48cff, 0x7dff9a][Math.floor(Math.random() * 5)];
      const n = 28;
      for (let i = 0; i < n; i++) {
        const an = (i / n) * Math.PI * 2, r = rnd(70, 110);
        const d = s.add.image(x, y, 'star').setTint(col).setScale(1.6).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.abyss + 0.5);
        s.tweens.add({ targets: d, x: x + Math.cos(an) * r, y: y + Math.sin(an) * r + 30, alpha: 0, scale: 0.6, duration: rnd(1200, 1800), ease: 'Quad.easeOut', onComplete: () => d.destroy() });
      }
      const fl = s.add.image(x, y, 'glow').setTint(col).setScale(4).setAlpha(0.5).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.abyss + 0.45);
      s.tweens.add({ targets: fl, alpha: 0, scale: 6, duration: 900, onComplete: () => fl.destroy() });
    }
  }
}
