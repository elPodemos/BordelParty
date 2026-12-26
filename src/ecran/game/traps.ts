// Les pièges du Sanctuaire, zone par zone : hache-pendule et roue de feu (véranda), feux d'artifice et
// dragon de papier (cour), mur de pics et stand de tir (allée), carpes et ponts (rivière), bambous (bosquet),
// geysers (onsen). Leviers, gong et bouton s'utilisent aussi depuis l'au-delà.
import Phaser from 'phaser';
import { DEPTH, VERANDA_H, floorDist, groundAt, randomFloorPoint, regionById } from './geometry';
import type { Arena, Fighter } from './fighter';
import type { Stage } from './stage';
import type { DeathCause } from '../../shared/protocol';
import type { LightSource } from './lighting';

const INK = 0x1a0e06;
const FB = "'Zen Maru Gothic', sans-serif";
type By = { pid: string; t: number } | null;

/** À qui attribuer une mort causée par un piège déclenché récemment. */
const blame = (by: By, a: Arena): string | undefined => (by && a.clock - by.t < 6 ? by.pid : undefined);
const alive = (a: Arena): Fighter[] => [...a.fighters].filter((f) => f.state === 'alive' && !f.heldBy);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Ce qu'on peut actionner avec « Agir » : levier, gong, bouton. */
export interface Usable {
  x: number; y: number; h: number;
  verb: string;
  use(pid: string, a: Arena): boolean;
}

type SwitchKind = 'lever' | 'gong' | 'button';

/** Le décor d'un interrupteur, avec son étiquette, et une petite animation quand on s'en sert. */
class SwitchArt {
  private g: Phaser.GameObjects.Graphics;
  private pressT = 0;

  constructor(scene: Phaser.Scene, private kind: SwitchKind, x: number, y: number, h: number, label: string) {
    this.g = scene.add.graphics();
    const t = scene.add.text(0, 24, label, { fontFamily: FB, fontSize: '13px', fontStyle: 'bold', color: '#fff6e8' })
      .setOrigin(0.5, 0).setStroke('#141a3a', 4);
    scene.add.container(x, y - h, [this.g, t]).setDepth(DEPTH.actors + y).setScale(1.4);
    this.draw(0, 1);
  }

  press(): void { this.pressT = 1; }

  update(dt: number, clock: number, ready: boolean): void {
    this.pressT = Math.max(0, this.pressT - dt * 1.4);
    this.draw(clock, ready ? 1 : 0.45);
  }

  private draw(clock: number, alpha: number): void {
    const g = this.g.clear(), p = this.pressT;
    if (this.kind === 'lever') {
      const rot = p > 0 ? 0.5 : -0.5;
      g.lineStyle(7, 0x2a2a2a).lineBetween(0, -4, Math.sin(rot) * 46, -4 - Math.cos(rot) * 46);
      g.fillStyle(0xc8102e, alpha).fillCircle(Math.sin(rot) * 46, -4 - Math.cos(rot) * 46, 9);
      g.lineStyle(2, INK).strokeCircle(Math.sin(rot) * 46, -4 - Math.cos(rot) * 46, 9);
      g.fillStyle(0x6a7088).fillRect(-20, -9, 40, 18);
      g.lineStyle(3, INK).strokeRect(-20, -9, 40, 18);
    } else if (this.kind === 'gong') {
      const wob = p > 0 ? Math.sin(clock * 50) * 3 * p : 0;
      g.fillStyle(0x3a1d0c).fillRect(-34, -88, 7, 92).fillRect(27, -88, 7, 92);
      g.fillStyle(0xc8102e).fillRect(-40, -96, 80, 10);
      g.lineStyle(2, 0x2a2a2a).lineBetween(-12, -86, -8 + wob, -70).lineBetween(12, -86, 8 + wob, -70);
      g.fillStyle(0xb8862b, alpha).fillCircle(wob, -42, 26);
      g.fillStyle(0xe8b84a, alpha).fillCircle(wob, -42, 18);
      g.lineStyle(3, INK).strokeCircle(wob, -42, 26);
      g.fillStyle(0x7a5418).fillCircle(wob, -42, 6);
    } else {
      const down = p > 0.6 ? 5 : 0;
      g.fillStyle(0x6a7088).fillRect(-6, -30, 12, 32);
      g.fillStyle(0xffb347).fillRect(-18, -34, 36, 8);
      g.fillStyle(0xc8102e, alpha).fillEllipse(0, -38 + down, 30, 16);
      g.fillStyle(0xff5a6a, alpha).fillEllipse(-4, -41 + down, 12, 5);
      g.lineStyle(3, INK).strokeEllipse(0, -38 + down, 30, 16);
    }
  }
}

/* ------------------------------------------------------------ véranda : hache-pendule */

class Pendulum {
  private readonly lane = 400;
  private readonly cx = 1400;
  private readonly amp = 560;
  private t = Math.random() * 6;
  private lastSign = 1;
  private g: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(DEPTH.actors + this.lane + 1);
    const s = scene.add.graphics().setDepth(DEPTH.stage + 0.6);
    const y = this.lane - VERANDA_H;
    s.fillStyle(INK, 0.5).fillRect(this.cx - this.amp - 50, y - 6, (this.amp + 50) * 2, 12);
    s.fillStyle(0xffb347, 0.7);
    for (let x = this.cx - this.amp - 40; x < this.cx + this.amp + 50; x += 48) s.fillTriangle(x, y - 4, x + 14, y - 4, x + 7, y + 4);
  }

  update(dt: number, a: Arena): void {
    this.t += dt * (a.sudden ? 2.3 : 1.85);
    const s = Math.sin(this.t), dir = Math.cos(this.t) > 0 ? 1 : -1;
    const bx = this.cx + this.amp * s;
    if (Math.sign(s) !== this.lastSign) { this.lastSign = Math.sign(s); a.sfx('swing', bx, 0.8); }

    // dessin : la corde descend du toit, la lame en croissant au bout
    const by = this.lane - VERANDA_H - 34, px = this.cx, py = -190;
    const ang = Math.atan2(by - py, bx - px);
    const g = this.g.clear();
    g.fillStyle(0x000000, 0.3).fillEllipse(bx, this.lane - VERANDA_H + 6, 110, 18);
    g.lineStyle(6, 0x3a2a1a).lineBetween(px, py, bx, by);
    g.lineStyle(2, 0x9aa3c0, 0.6).lineBetween(px, py, bx, by);
    const nx = Math.cos(ang), ny = Math.sin(ang), tx = -ny, ty = nx; // axe de la corde et perpendiculaire
    const pts: Phaser.Math.Vector2[] = [];
    for (let i = 0; i <= 12; i++) {
      const u = -1 + (i / 12) * 2;
      pts.push(new Phaser.Math.Vector2(bx + tx * u * 62 + nx * (28 - u * u * 24), by + ty * u * 62 + ny * (28 - u * u * 24)));
    }
    for (let i = 12; i >= 0; i--) {
      const u = -1 + (i / 12) * 2;
      pts.push(new Phaser.Math.Vector2(bx + tx * u * 44 + nx * (2 - u * u * 6), by + ty * u * 44 + ny * (2 - u * u * 6)));
    }
    g.fillStyle(0xd8dde8).fillPoints(pts, true);
    g.lineStyle(3, INK).strokePoints(pts, true);
    g.fillStyle(0x8a0f1e, 0.8).fillCircle(bx + nx * 18 + tx * 20, by + ny * 18 + ty * 20, 5);
    g.fillStyle(0x6b6577).fillCircle(bx, by, 9);
    // traînée quand elle file au centre
    if (Math.abs(s) < 0.5) {
      g.lineStyle(4, 0xffffff, 0.25).beginPath();
      g.arc(px, py, Math.hypot(bx - px, by - py) + 20, ang - dir * 0.12, ang, dir < 0).strokePath();
    }

    for (const f of alive(a)) {
      if (groundAt(f.x, f.y).region?.id !== 'veranda' || f.z > VERANDA_H + 70) continue;
      if (Math.abs(f.y - this.lane) < 40 && Math.abs(f.x - bx) < 50) {
        a.kill(f, { cause: 'hache', dirX: dir });
        a.shake(0.014, 260);
      }
    }
  }
}

/* ------------------------------------------------------------ véranda : roue de feu et gong */

class FireWheel {
  private readonly lane = 470;
  private x = 0;
  private z = VERANDA_H;
  private vz = 0;
  private rolling = false;
  private wait = 22;
  private rot = 0;
  private by: By = null;
  private g: Phaser.GameObjects.Graphics;
  private fire: Phaser.GameObjects.Particles.ParticleEmitter;
  private art: SwitchArt;
  readonly usable: Usable;

  constructor(scene: Phaser.Scene) {
    this.g = scene.add.graphics().setVisible(false);
    this.fire = scene.add.particles(0, 0, 'glow', {
      speed: { min: 20, max: 90 }, angle: { min: 240, max: 300 }, lifespan: 420,
      scale: { start: 0.35, end: 0 }, alpha: { start: 0.9, end: 0 }, tint: [0xff5a36, 0xffb347, 0xffd166],
      blendMode: Phaser.BlendModes.ADD, frequency: 18, emitting: false,
    }).setDepth(DEPTH.overlay - 8);
    const sw = { x: 2060, y: 320 };
    this.art = new SwitchArt(scene, 'gong', sw.x, sw.y, VERANDA_H, 'GONG');
    this.usable = {
      ...sw, h: VERANDA_H, verb: 'frappé le gong',
      use: (pid, a) => {
        if (this.rolling) return false;
        a.sfx('gong', sw.x);
        this.art.press();
        this.by = { pid, t: a.clock };
        this.launch(a);
        return true;
      },
    };
  }

  light(out: LightSource[]): void {
    if (this.rolling) out.push({ x: this.x, y: this.lane - this.z - 46, r: 260, a: 1 });
  }

  private launch(a: Arena): void {
    this.rolling = true;
    this.x = 2090; this.z = VERANDA_H; this.vz = 0;
    this.g.setVisible(true);
    this.fire.start();
    a.sfx('fire', this.x); a.sfx('roar', this.x, 0.5);
    a.announce('La roue de feu dévale la véranda !');
  }

  update(dt: number, a: Arena): void {
    this.art.update(dt, a.clock, !this.rolling);
    if (!this.rolling) {
      this.wait -= dt;
      if (this.wait <= 0) { this.by = null; this.launch(a); }
      return;
    }
    this.x -= (a.sudden ? 640 : 520) * dt;
    this.rot -= dt * 11;
    if (this.x < 700) { this.vz -= 1700 * dt; this.z += this.vz * dt; }
    const sy = this.lane - this.z;
    const g = this.g.clear().setDepth(this.x < 700 ? DEPTH.behind : DEPTH.actors + this.lane);
    g.fillStyle(0x000000, 0.3).fillEllipse(this.x, this.lane - VERANDA_H + 4, 90, 16).setVisible(true);
    const r = 46, cy = sy - r;
    g.lineStyle(10, 0x3a1d0c).strokeCircle(this.x, cy, r);
    g.lineStyle(4, 0xff5a36).strokeCircle(this.x, cy, r + 4);
    for (let i = 0; i < 6; i++) {
      const an = this.rot + (i / 6) * Math.PI * 2;
      g.lineStyle(5, 0x5a3012).lineBetween(this.x, cy, this.x + Math.cos(an) * r, cy + Math.sin(an) * r);
      g.fillStyle(0xffd166).fillCircle(this.x + Math.cos(an) * (r + 6), cy + Math.sin(an) * (r + 6), 6);
    }
    g.fillStyle(0x6b6577).fillCircle(this.x, cy, 10);
    this.fire.setPosition(this.x, cy);

    if (this.z > VERANDA_H - 40) {
      for (const f of alive(a)) {
        if (Math.abs(f.y - this.lane) > 70 || f.z > VERANDA_H + 90 || f.z < VERANDA_H - 30) continue;
        const dx = Math.abs(f.x - this.x);
        if (dx < 50 && Math.abs(f.y - this.lane) < 40) {
          a.kill(f, { cause: 'feu', killer: blame(this.by, a) });
          a.shake(0.01, 200);
        } else if (dx < 110) {
          a.knock(f, -0.4, f.y > this.lane ? 1 : -1, 10, 520, this.by?.pid ?? null, 300);
          a.ignite(f, 2.2, this.by?.pid ?? null);
        }
      }
    }
    if (this.z < -500) {
      this.rolling = false;
      this.g.setVisible(false);
      this.fire.stop();
      this.wait = a.sudden ? 14 : 26;
    }
  }
}

/* ------------------------------------------------------------ cour : feux d'artifice */

interface Shell { x: number; y: number; t: number; color: number }

class Fireworks {
  private wait = 20;
  private shells: Shell[] = [];
  private g: Phaser.GameObjects.Graphics;

  constructor(private scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(DEPTH.overlay - 20);
  }

  update(dt: number, a: Arena): void {
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = a.sudden ? 8 : 16;
      const n = 3 + Math.floor(Math.random() * 2);
      const colors = [0xff3b6b, 0xffd166, 0x7fd4ff, 0xb48cff, 0x7dff9a];
      for (let i = 0; i < n; i++) {
        // un sur deux vise quelqu'un dans la cour
        const target = Math.random() < 0.5 ? alive(a).filter((f) => groundAt(f.x, f.y).region?.id === 'court')[0] : undefined;
        const p = target ? { x: target.x + rnd(-40, 40), y: target.y + rnd(-30, 30) } : randomFloorPoint(['court'], 60);
        this.shells.push({ x: p.x, y: p.y, t: -i * 0.25 - 1.4, color: colors[i % colors.length] });
      }
      a.sfx('rocket');
      a.popText(1400, 560, '花火', '#ffd166');
    }

    const g = this.g.clear();
    for (const s of this.shells) {
      s.t += dt;
      if (s.t < 0) {
        // cercle d'alerte au sol, et la fusée qui descend
        const k = 1 + s.t / 1.4;
        const blink = Math.sin(a.clock * 20) > 0;
        g.lineStyle(3, blink ? 0xff3b3b : 0xffb347, 0.9).strokeEllipse(s.x, s.y, 220, 136);
        g.fillStyle(s.color, 0.25 + k * 0.3).fillEllipse(s.x, s.y, 220 * k, 136 * k);
        if (k > 0) {
          const rx = s.x + (1 - k) * 260, ry = s.y - (1 - k) * 760;
          g.lineStyle(3, 0xffd166, 0.7).lineBetween(rx, ry, rx + 40, ry - 110);
          g.fillStyle(0xffffff).fillCircle(rx, ry, 5);
        }
        continue;
      }
      if (s.t - dt < 0) this.explode(s, a);
    }
    this.shells = this.shells.filter((s) => s.t < 0);
  }

  private explode(s: Shell, a: Arena): void {
    a.sfx('firework', s.x);
    a.flash(s.x, s.y - 30, 320, 0.6);
    a.shake(0.006, 140);
    // gerbe d'étincelles
    for (let i = 0; i < 26; i++) {
      const an = (i / 26) * Math.PI * 2, sp = rnd(90, 170);
      const d = this.scene.add.circle(s.x, s.y - 30, rnd(3, 6), i % 3 ? s.color : 0xffffff).setDepth(DEPTH.overlay - 5).setBlendMode(Phaser.BlendModes.ADD);
      this.scene.tweens.add({ targets: d, x: s.x + Math.cos(an) * sp, y: s.y - 30 + Math.sin(an) * sp * 0.62 + 30, alpha: 0, scale: 0.3, duration: rnd(500, 800), ease: 'Quad.easeOut', onComplete: () => d.destroy() });
    }
    const flash = this.scene.add.image(s.x, s.y - 20, 'glow').setTint(s.color).setScale(3).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.overlay - 6);
    this.scene.tweens.add({ targets: flash, alpha: 0, scale: 4.5, duration: 420, onComplete: () => flash.destroy() });
    const smoke = this.scene.add.ellipse(s.x, s.y, 160, 70, 0x2a2630, 0.5).setDepth(DEPTH.decals + 0.5);
    this.scene.tweens.add({ targets: smoke, alpha: 0, duration: 3000, onComplete: () => smoke.destroy() });
    for (const f of alive(a)) {
      const d = floorDist(s.x, s.y, f.x, f.y);
      if (d > 115 || f.z > 120) continue;
      if (d < 42) { a.kill(f, { cause: 'feu' }); continue; }
      a.knock(f, f.x - s.x || 1, (f.y - s.y) / 0.62, 14, 560, null, 320);
      a.ignite(f, 1.6);
    }
  }
}

/* ------------------------------------------------------------ cour : la parade du dragon */

const PARADE: [number, number][] = [[2470, 1320], [2470, 640], [1210, 650], [660, 690], [650, 1210], [1500, 1230]];
const SEGS = 10, GAP = 48;

class Dragon {
  private s = -1;
  private wait = 30;
  private len: number;
  private gfx: Phaser.GameObjects.Graphics[] = [];
  private hitAt = new Map<string, number>();

  constructor(scene: Phaser.Scene) {
    let l = 0;
    for (let i = 1; i < PARADE.length; i++) l += Math.hypot(PARADE[i][0] - PARADE[i - 1][0], PARADE[i][1] - PARADE[i - 1][1]);
    this.len = l;
    for (let i = 0; i < SEGS; i++) this.gfx.push(scene.add.graphics().setVisible(false));
  }

  /** La tête du dragon porte une lanterne. */
  light(out: LightSource[]): void {
    if (this.s < 0 || this.s > this.len) return;
    const p = this.at(this.s);
    out.push({ x: p.x, y: p.y - 70, r: 200, a: 0.85 });
  }

  /** Point du parcours à la distance d, et direction. */
  private at(d: number): { x: number; y: number; dx: number; dy: number } {
    for (let i = 1; i < PARADE.length; i++) {
      const [x0, y0] = PARADE[i - 1], [x1, y1] = PARADE[i];
      const l = Math.hypot(x1 - x0, y1 - y0);
      if (d <= l || i === PARADE.length - 1) {
        const k = Phaser.Math.Clamp(d / l, 0, 1);
        return { x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * k, dx: (x1 - x0) / l, dy: (y1 - y0) / l };
      }
      d -= l;
    }
    return { x: PARADE[0][0], y: PARADE[0][1], dx: 0, dy: -1 };
  }

  update(dt: number, a: Arena): void {
    if (this.s < 0) {
      this.wait -= dt;
      if (this.wait <= 0) {
        this.s = 0;
        a.announce('La parade du dragon arrive !');
        a.sfx('roar', 2470);
        a.popText(2470, 1200, '龍', '#ff5a36');
      }
      return;
    }
    this.s += dt * (a.sudden ? 330 : 260);
    if (Math.floor(this.s / 260) !== Math.floor((this.s - dt * 260) / 260)) a.sfx('roar', this.at(this.s).x, 0.35);
    for (let i = 0; i < SEGS; i++) {
      const d = this.s - i * GAP;
      const g = this.gfx[i];
      if (d < 0 || d > this.len) { g.setVisible(false); continue; }
      const p = this.at(d);
      const h = Math.max(0, groundAt(p.x, p.y).h);
      const bob = Math.sin(a.clock * 9 - i * 0.7) * 8;
      this.drawSeg(g.clear().setVisible(true).setDepth(DEPTH.actors + p.y), i, p.x, p.y - h, bob, p.dx, a.clock);
      const r = i === 0 ? 62 : 46;
      for (const f of alive(a)) {
        if (f.z > h + 80 || floorDist(p.x, p.y, f.x, f.y) > r) continue;
        if ((this.hitAt.get(f.pid) ?? -9) > a.clock - 0.6) continue;
        this.hitAt.set(f.pid, a.clock);
        // projeté sur le côté du cortège
        const side = (f.x - p.x) * -p.dy + (f.y - p.y) * p.dx >= 0 ? 1 : -1;
        a.knock(f, -p.dy * side + p.dx * 0.5, p.dx * side + p.dy * 0.5, i === 0 ? 14 : 8, i === 0 ? 720 : 560, null, 380);
        a.popText(f.x, f.y - 130, 'ドドン', '#ffd166');
        a.sfx('heavy', f.x, 0.8);
      }
    }
    if (this.s - SEGS * GAP > this.len) {
      this.s = -1;
      this.wait = a.sudden ? 18 : 32;
      for (const g of this.gfx) g.setVisible(false);
    }
  }

  private drawSeg(g: Phaser.GameObjects.Graphics, i: number, x: number, y: number, bob: number, dx: number, clock: number): void {
    const by = y - 70 + bob;
    // jambes des porteurs
    for (const o of [-12, 12]) {
      const step = Math.sin(clock * 14 + i + o) * 6;
      g.lineStyle(5, 0x141a3a).lineBetween(x + o, y - 34, x + o + step, y);
      g.lineStyle(3, 0x141a3a).lineBetween(x + o * 0.8, by + 10, x + o * 0.8, y - 34);
    }
    g.fillStyle(0x000000, 0.3).fillEllipse(x, y + 2, 60, 14);
    if (i === 0) {
      const f = dx < -0.2 ? -1 : 1;
      g.fillStyle(0xc8102e).fillEllipse(x, by, 92, 62);
      g.fillStyle(0xffd166).fillEllipse(x + f * 30, by + 14, 46, 20);       // mâchoire
      g.fillStyle(0x8a0f1e).fillEllipse(x + f * 34, by + 8, 30, 10);         // gueule
      g.fillStyle(0xffffff).fillTriangle(x + f * 22, by + 4, x + f * 28, by + 4, x + f * 25, by + 12);
      g.fillStyle(0xffffff).fillCircle(x + f * 14, by - 12, 10);
      g.fillStyle(INK).fillCircle(x + f * 17, by - 12, 5);
      g.lineStyle(5, 0xffd166).lineBetween(x - f * 10, by - 26, x - f * 30, by - 60).lineBetween(x + f * 4, by - 30, x - f * 6, by - 64);
      g.lineStyle(3, 0xffd166).beginPath().moveTo(x + f * 40, by + 2).lineTo(x + f * 70, by - 12 + Math.sin(clock * 6) * 8).strokePath();
      g.lineStyle(3, INK).strokeEllipse(x, by, 92, 62);
    } else {
      const c = i % 2 ? 0xd9203c : 0xc8102e;
      g.fillStyle(c).fillEllipse(x, by, 58, 44);
      g.fillStyle(0xffd166).fillEllipse(x, by + 14, 46, 12);
      g.fillStyle(0xffd166).fillTriangle(x - 8, by - 20, x + 8, by - 20, x, by - 36);
      g.lineStyle(3, INK).strokeEllipse(x, by, 58, 44);
    }
  }
}

/* ------------------------------------------------------------ allée : le mur de pics */

class SpikeWall {
  private readonly x0 = 2240;
  private readonly x1 = 2576;
  private readonly top = 552;
  private readonly bottom = 1300;
  private y = this.top;
  private phase: 'idle' | 'warn' | 'push' | 'hold' | 'back' = 'idle';
  private t = 18;
  private g: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.g = scene.add.graphics();
  }

  update(dt: number, a: Arena): void {
    this.t -= dt;
    switch (this.phase) {
      case 'idle':
        if (this.t <= 0) { this.phase = 'warn'; this.t = 1.6; a.sfx('rumble', 2400); a.announce('Le mur de pics avance dans l’allée !'); }
        break;
      case 'warn':
        if (this.t <= 0) this.phase = 'push';
        break;
      case 'push':
        this.y += (a.sudden ? 110 : 80) * dt;
        if (Math.floor(a.clock * 1.5) !== Math.floor((a.clock - dt) * 1.5)) a.sfx('rumble', 2400, 0.5);
        if (this.y >= this.bottom) { this.y = this.bottom; this.phase = 'hold'; this.t = 1.2; }
        break;
      case 'hold':
        if (this.t <= 0) this.phase = 'back';
        break;
      case 'back':
        this.y -= 220 * dt;
        if (this.y <= this.top) { this.y = this.top; this.phase = 'idle'; this.t = a.sudden ? 7 : 13; }
        break;
    }

    for (const f of alive(a)) {
      if (f.x < this.x0 - 4 || f.x > this.x1 + 4 || f.z > 100) continue;
      if (this.phase === 'push' && f.y > this.y - 14 && f.y < this.y + 26) {
        a.kill(f, { cause: 'pics', dirY: 1 });
        a.shake(0.01, 200);
      } else if (this.phase === 'back' && f.y < this.y && f.y > this.y - 30) f.y = this.y - 30; // le dos du mur pousse
    }

    // dessin : palissade de bois cerclée de fer, pics vers l'avant
    const g = this.g.clear().setDepth(DEPTH.actors + this.y + 1);
    const jit = this.phase === 'warn' ? Math.sin(a.clock * 60) * 2 : 0;
    const x0 = this.x0 + jit, w = this.x1 - this.x0, y = this.y;
    g.fillStyle(0x000000, 0.35).fillRect(x0, y - 4, w, 14);
    g.fillStyle(0x3a2010).fillRect(x0, y - 150, w, 150);
    for (let x = x0; x < x0 + w; x += 24) g.fillStyle((x / 24) % 2 ? 0x5a3214 : 0x4a2a10).fillRect(x, y - 150, 22, 150);
    g.fillStyle(0x6b6577).fillRect(x0, y - 128, w, 10).fillRect(x0, y - 44, w, 10);
    g.lineStyle(3, INK).strokeRect(x0, y - 150, w, 150);
    for (let x = x0 + 16; x < x0 + w; x += 30) {
      for (const row of [y - 100, y - 28]) {
        g.fillStyle(0xd8dde8).fillTriangle(x - 8, row, x + 8, row, x, row + 30);
        g.fillStyle(0x8a0f1e, 0.7).fillTriangle(x - 3, row + 18, x + 3, row + 18, x, row + 30);
      }
    }
    if (this.phase === 'warn') {
      g.fillStyle(0xff3b3b, Math.sin(a.clock * 18) > 0 ? 0.35 : 0.1).fillRect(x0, y, w, 120);
    }
  }
}

/* ------------------------------------------------------------ allée : le stand de tir */

interface Cork { x: number; y: number; vx: number; vy: number; life: number; img: Phaser.GameObjects.Arc }

class ShootingStand {
  private corks: Cork[] = [];
  private volley = 0;
  private next = 0;
  private cd = 0;
  private by: By = null;
  private art: SwitchArt;
  readonly usable: Usable;

  constructor(private scene: Phaser.Scene) {
    const sw = { x: 2530, y: 1250 };
    this.art = new SwitchArt(scene, 'button', sw.x, sw.y, 0, 'TIR');
    this.usable = {
      ...sw, h: 0, verb: 'déclenché le stand de tir',
      use: (pid, a) => {
        if (this.cd > 0) return false;
        this.cd = 9;
        this.volley = 10;
        this.next = 0.4;
        this.by = { pid, t: a.clock };
        this.art.press();
        a.sfx('button', sw.x);
        a.popText(2640, 1080, 'パンパン', '#ffd166');
        return true;
      },
    };
  }

  update(dt: number, a: Arena): void {
    this.cd = Math.max(0, this.cd - dt);
    this.art.update(dt, a.clock, this.cd === 0);
    if (this.volley > 0) {
      this.next -= dt;
      if (this.next <= 0) {
        this.next = 0.14;
        this.volley--;
        const sx = 2590, sy = [670, 870, 1070, 1235][this.volley % 4];
        const targets = alive(a).filter((f) => f.x > 1500 && f.x < 2580);
        const t = targets[Math.floor(Math.random() * targets.length)];
        const tx = t ? t.x : sx - 600, ty = t ? t.y : sy + rnd(-60, 60);
        const len = Math.hypot(tx - sx, ty - sy) || 1;
        const img = this.scene.add.circle(sx, sy - 60, 7, 0xe8c89a).setStrokeStyle(2, INK);
        this.corks.push({ x: sx, y: sy, vx: ((tx - sx) / len) * 1000, vy: ((ty - sy) / len) * 1000, life: 1.2, img });
        a.sfx('cork', sx, 0.8);
      }
    }
    for (const c of this.corks) {
      c.x += c.vx * dt; c.y += c.vy * dt; c.life -= dt;
      c.img.setPosition(c.x, c.y - 60).setDepth(DEPTH.actors + c.y + 1);
      for (const f of alive(a)) {
        if (floorDist(c.x, c.y, f.x, f.y) < 34 && f.z < 120) {
          a.knock(f, c.vx, c.vy, 7, 540, this.by?.pid ?? null, 200);
          a.bleed(f.x, f.y - f.z - 80, 4);
          a.sfx('punch', f.x, 0.6);
          c.life = 0;
          break;
        }
      }
    }
    for (const c of this.corks) if (c.life <= 0) c.img.destroy();
    this.corks = this.corks.filter((c) => c.life > 0);
  }
}

/* ------------------------------------------------------------ rivière : carpes et ponts */

interface Leap { x: number; y0: number; y1: number; t: number; hit: boolean }

class River {
  private leaps: Leap[] = [];
  private cd = 5;
  private broken = 0;
  private by: By = null;
  private g: Phaser.GameObjects.Graphics;
  private swim: Phaser.GameObjects.Graphics;
  private koi = Array.from({ length: 6 }, (_, i) => ({ y: 300 + i * 240, s: rnd(30, 60) * (i % 2 ? 1 : -1), p: Math.random() * 6 }));
  private art: SwitchArt;
  readonly usable: Usable;

  constructor(private scene: Phaser.Scene, private stage: Stage) {
    this.g = scene.add.graphics().setDepth(DEPTH.overlay - 30);
    this.swim = scene.add.graphics().setDepth(DEPTH.stage - 0.85);
    for (const id of ['bridgeN', 'bridgeS']) { regionById(id).off = false; stage.breakBridge(id, false); }
    const sw = { x: 600, y: 930 };
    this.art = new SwitchArt(scene, 'lever', sw.x, sw.y, 0, 'PONTS');
    this.usable = {
      ...sw, h: 0, verb: 'fait sauter les ponts',
      use: (pid, a) => {
        if (this.broken > 0) return false;
        this.by = { pid, t: a.clock };
        this.art.press();
        this.setBroken(true, a);
        return true;
      },
    };
  }

  /** Qui a fait tomber les gens à l'eau. */
  blame(a: Arena): string | undefined { return blame(this.by, a); }

  private setBroken(b: boolean, a: Arena): void {
    this.broken = b ? 8 : 0;
    for (const id of ['bridgeN', 'bridgeS']) {
      const r = regionById(id);
      r.off = b;
      this.stage.breakBridge(id, b);
      if (!b) continue;
      a.sfx('crack', (r.x0 + r.x1) / 2);
      for (let i = 0; i < 12; i++) {
        const p = this.scene.add.rectangle(rnd(r.x0, r.x1), rnd(r.y0, r.y1), 14, rnd(30, 60), 0x9a5226).setStrokeStyle(2, INK).setDepth(DEPTH.stage - 0.7).setAngle(rnd(0, 180));
        this.scene.tweens.add({ targets: p, y: p.y + rnd(40, 160), angle: p.angle + rnd(-90, 90), alpha: 0, duration: rnd(1500, 3000), onComplete: () => p.destroy() });
      }
    }
    if (b) a.announce('Les ponts s’effondrent !');
  }

  update(dt: number, a: Arena): void {
    this.art.update(dt, a.clock, this.broken === 0);
    if (this.broken > 0) {
      this.broken -= dt;
      if (this.broken <= 0) this.setBroken(false, a);
    }

    // les carpes guettent ceux qui traînent sur les ponts
    this.cd -= dt;
    if (this.cd <= 0) {
      const on = alive(a).filter((f) => groundAt(f.x, f.y).region?.kind === 'bridge' && f.z < 30);
      if (on.length) {
        const f = on[Math.floor(Math.random() * on.length)];
        const r = groundAt(f.x, f.y).region!;
        const down = Math.random() < 0.5;
        this.leaps.push({ x: f.x, y0: down ? r.y0 - 40 : r.y1 + 40, y1: down ? r.y1 + 50 : r.y0 - 50, t: -0.8, hit: false });
        this.cd = a.sudden ? 2.5 : 4.5;
      } else this.cd = 0.5;
    }

    const g = this.g.clear();
    for (const l of this.leaps) {
      l.t += dt;
      if (l.t < 0) {
        // remous sous le pont : elle arrive
        const k = 1 + l.t / 0.8;
        g.lineStyle(3, 0xd9f4ff, 0.8).strokeEllipse(l.x, l.y0, 30 + k * 40, 10 + k * 14);
        g.fillStyle(0xff7a1a, 0.5 * k).fillEllipse(l.x, l.y0, 30, 10);
        continue;
      }
      if (l.t - dt < 0) a.sfx('splash', l.x, 0.6);
      const k = Math.min(1, l.t / 0.55);
      const y = l.y0 + (l.y1 - l.y0) * k, z = Math.sin(k * Math.PI) * 130;
      this.fish(g, l.x, y - z, (l.y1 > l.y0 ? 1 : -1) * (k - 0.5) * 2.2, 1.6);
      if (!l.hit && k > 0.3 && k < 0.7) {
        for (const f of alive(a)) {
          if (Math.abs(f.x - l.x) < 50 && Math.abs(f.y - y) < 40 && f.z < 140) {
            l.hit = true;
            a.knock(f, rnd(-0.3, 0.3), l.y1 > l.y0 ? 1 : -1, 12, 620, null, 260);
            a.bleed(f.x, f.y - f.z - 80, 12);
            a.popText(f.x, f.y - 140, 'ビチッ', '#ff9a3a');
            a.sfx('heavy', f.x);
          }
        }
      }
      if (k >= 1 && l.t - dt < 0.55) a.sfx('splash', l.x, 0.5);
    }
    this.leaps = this.leaps.filter((l) => l.t < 0.6);

    // carpes qui nagent (décor)
    const s = this.swim.clear();
    for (const c of this.koi) {
      c.y += c.s * dt;
      if (c.y > 1700) c.y = 260; if (c.y < 260) c.y = 1700;
      const x = 490 + Math.sin(a.clock * 0.7 + c.p) * 40;
      s.fillStyle(0x000000, 0.18).fillEllipse(x + 4, c.y + 6, 16, 38);
      this.fish(s, x, c.y, c.s > 0 ? Math.PI / 2 : -Math.PI / 2, 1, a.clock + c.p);
    }
  }

  /** Une carpe koï, angle en radians (0 : tête à droite). */
  private fish(g: Phaser.GameObjects.Graphics, x: number, y: number, ang: number, scale: number, wig = 0): void {
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const P = (u: number, v: number) => new Phaser.Math.Vector2(x + (u * ca - v * sa) * scale, y + (u * sa + v * ca) * scale);
    const tail = Math.sin(wig * 8) * 4;
    g.fillStyle(0xff7a1a).fillPoints([P(22, 0), P(10, -9), P(-10, -8), P(-20, 0), P(-10, 8), P(10, 9)], true);
    g.fillStyle(0xfff6e8).fillPoints([P(16, -3), P(4, -7), P(-2, 0), P(6, 6)], true);
    g.fillStyle(0xff7a1a).fillTriangle(P(-18, 0).x, P(-18, 0).y, P(-32, -9 + tail).x, P(-32, -9 + tail).y, P(-32, 9 + tail).x, P(-32, 9 + tail).y);
    g.fillStyle(INK).fillCircle(P(16, -4).x, P(16, -4).y, 1.6 * scale);
  }
}

/* ------------------------------------------------------------ bosquet : les bambous qui tombent */

interface Bamboo { bx: number; y: number; dir: 1 | -1; t: number; done: boolean }

class BambooGrove {
  private wait = 10;
  private falls: Bamboo[] = [];
  private g: Phaser.GameObjects.Graphics;
  private readonly LEN = 300;

  constructor(scene: Phaser.Scene) {
    this.g = scene.add.graphics();
  }

  update(dt: number, a: Arena): void {
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = a.sudden ? 2.2 : rnd(3.5, 5.5);
      const dir = Math.random() < 0.5 ? 1 : -1;
      // de préférence vers quelqu'un qui traîne dans le bosquet
      const inside = alive(a).filter((f) => groundAt(f.x, f.y).region?.id === 'bamboo');
      const y = inside.length && Math.random() < 0.7 ? inside[0].y : rnd(1290, 1445);
      this.falls.push({ bx: dir > 0 ? 575 : 985, y: Phaser.Math.Clamp(y, 1285, 1450), dir, t: -1.3, done: false });
      a.sfx('creak', dir > 0 ? 575 : 985, 0.8);
    }
    const g = this.g.clear().setDepth(DEPTH.actors + 1480); // devant les touffes du bosquet
    for (const b of this.falls) {
      b.t += dt;
      const x0 = b.bx, x1 = b.bx + b.dir * this.LEN;
      if (b.t < 0) {
        const blink = Math.sin(a.clock * 20) > 0;
        g.fillStyle(blink ? 0xff3b3b : 0xffb347, 0.5).fillRect(Math.min(x0, x1), b.y - 22, this.LEN, 44);
        g.lineStyle(3, 0xff3b3b, 0.95).strokeRect(Math.min(x0, x1), b.y - 22, this.LEN, 44);
      }
      // le bambou : debout qui penche, puis couché
      const k = b.t < 0 ? Math.max(0, (b.t + 0.5) / 0.5) * 0.06 : Math.min(1, b.t / 0.4);
      const an = -Math.PI / 2 + b.dir * (Math.PI / 2) * (b.t < 0 ? k : Phaser.Math.Easing.Quadratic.In(k));
      const tx = x0 + Math.cos(an) * this.LEN, ty = b.y + Math.sin(an) * this.LEN * (b.t >= 0.4 ? 1 : 1);
      const alpha = b.t > 1.6 ? Math.max(0, 1 - (b.t - 1.6) / 0.6) : 1;
      g.lineStyle(24, INK, alpha).lineBetween(x0, b.y, tx, ty);
      g.lineStyle(18, 0xc9b24a, alpha).lineBetween(x0, b.y, tx, ty);
      g.lineStyle(6, 0xf1e08a, alpha).lineBetween(x0, b.y - 4, tx, ty - 4);
      for (let i = 1; i < 8; i++) {
        const u = i / 8, nx = x0 + (tx - x0) * u, ny = b.y + (ty - b.y) * u;
        g.fillStyle(0x6a5a1a, alpha).fillCircle(nx, ny, 10);
      }
      g.fillStyle(0x6fae3a, alpha).fillEllipse(tx, ty, 70, 36);
      if (b.done && b.t < 0.7) g.fillStyle(0xd8c9a0, 0.6 * (1 - (b.t - 0.4) / 0.3)).fillEllipse((x0 + tx) / 2, b.y, this.LEN + 40, 50); // poussière
      if (!b.done && b.t >= 0.4) {
        b.done = true;
        a.sfx('bamboo', (x0 + x1) / 2);
        a.shake(0.008, 160);
        for (const f of alive(a)) {
          const fx = (f.x - x0) * b.dir;
          if (fx < 0 || fx > this.LEN || f.z > 70) continue;
          const dy = Math.abs(f.y - b.y);
          if (dy < 24) a.kill(f, { cause: 'bambou' });
          else if (dy < 64) a.knock(f, 0, f.y > b.y ? 1 : -1, 8, 420, null, 200);
        }
      }
    }
    this.falls = this.falls.filter((b) => b.t < 2.2);
  }
}

/* ------------------------------------------------------------ onsen : geysers et bassin bouillant */

interface Geyser { x: number; y: number; t: number; phase: 'idle' | 'warn' | 'erupt'; hit: Set<string> }

class Onsen {
  private gs: Geyser[] = [[1955, 1380], [2340, 1380], [2140, 1470]].map(([x, y], i) => ({ x, y, t: 8 + i * 2.5, phase: 'idle' as const, hit: new Set<string>() }));
  private g: Phaser.GameObjects.Graphics;
  private steamT = 0;

  constructor(private scene: Phaser.Scene) {
    this.g = scene.add.graphics();
  }

  update(dt: number, a: Arena): void {
    // la vapeur du bassin
    this.steamT -= dt;
    if (this.steamT <= 0) {
      this.steamT = 0.25;
      const p = this.scene.add.ellipse(rnd(2030, 2250), rnd(1320, 1430), rnd(30, 60), rnd(20, 34), 0xffffff, 0.25).setDepth(DEPTH.overlay - 40);
      this.scene.tweens.add({ targets: p, y: p.y - rnd(80, 140), scale: 2, alpha: 0, duration: rnd(1600, 2400), onComplete: () => p.destroy() });
    }
    const g = this.g.clear().setDepth(DEPTH.actors + 1490);
    for (const s of this.gs) {
      s.t -= dt;
      if (s.t <= 0) {
        if (s.phase === 'idle') { s.phase = 'warn'; s.t = 1.1; }
        else if (s.phase === 'warn') { s.phase = 'erupt'; s.t = 0.9; s.hit.clear(); a.sfx('geyser', s.x); a.shake(0.004, 120); a.flash(s.x, s.y - 120, 200, 0.9); }
        else { s.phase = 'idle'; s.t = a.sudden ? rnd(2.5, 4) : rnd(5, 8.5); }
      }
      // le trou fumant
      g.fillStyle(0x3a3440).fillEllipse(s.x, s.y, 56, 22);
      g.fillStyle(0x7fd4ff, 0.6).fillEllipse(s.x, s.y, 36, 13);
      if (s.phase === 'warn') {
        for (let i = 0; i < 4; i++) {
          const ph = (a.clock * 3 + i * 0.25) % 1;
          g.fillStyle(0xffffff, 0.7 * (1 - ph)).fillCircle(s.x + Math.sin(i * 2.1) * 16, s.y - ph * 30, 4 + ph * 6);
        }
        g.lineStyle(3, Math.sin(a.clock * 20) > 0 ? 0xff3b3b : 0xffb347, 0.8).strokeEllipse(s.x, s.y, 120, 60);
      } else if (s.phase === 'erupt') {
        const k = 1 - s.t / 0.9, hgt = 300 * Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.5) * (k > 0.8 ? (1 - k) * 5 : 1);
        g.fillStyle(0xd9f4ff, 0.85).fillTriangle(s.x - 26, s.y, s.x + 26, s.y, s.x, s.y - hgt);
        g.fillStyle(0xffffff, 0.9).fillEllipse(s.x + Math.sin(a.clock * 30) * 6, s.y - hgt, 70, 46);
        g.fillStyle(0xffffff, 0.6).fillEllipse(s.x, s.y - 6, 90, 30);
        for (const f of alive(a)) {
          if (s.hit.has(f.pid) || floorDist(s.x, s.y, f.x, f.y) > 58 || f.z > 200) continue;
          s.hit.add(f.pid);
          a.knock(f, rnd(-1, 1), rnd(-1, 1), 14, 220, null, 1150);
          a.popText(f.x, f.y - 160, 'ジュッ', '#d9f4ff');
          a.sfx('scream', f.x, 0.6);
        }
      }
    }
  }
}

/* ------------------------------------------------------------ ensemble */

export class Traps {
  private pendulum: Pendulum;
  private wheel: FireWheel;
  private fireworks: Fireworks;
  private dragon: Dragon;
  private wall: SpikeWall;
  private stand: ShootingStand;
  readonly river: River;
  private grove: BambooGrove;
  private onsen: Onsen;
  readonly usables: Usable[];

  constructor(scene: Phaser.Scene, stage: Stage) {
    this.pendulum = new Pendulum(scene);
    this.wheel = new FireWheel(scene);
    this.fireworks = new Fireworks(scene);
    this.dragon = new Dragon(scene);
    this.wall = new SpikeWall(scene);
    this.stand = new ShootingStand(scene);
    this.river = new River(scene, stage);
    this.grove = new BambooGrove(scene);
    this.onsen = new Onsen(scene);
    this.usables = [this.wheel.usable, this.stand.usable, this.river.usable];
  }

  update(dt: number, a: Arena): void {
    this.pendulum.update(dt, a);
    this.wheel.update(dt, a);
    this.fireworks.update(dt, a);
    this.dragon.update(dt, a);
    this.wall.update(dt, a);
    this.stand.update(dt, a);
    this.river.update(dt, a);
    this.grove.update(dt, a);
    this.onsen.update(dt, a);
  }

  lights(out: LightSource[]): void {
    this.wheel.light(out);
    this.dragon.light(out);
  }

  blame(cause: DeathCause, a: Arena): string | undefined {
    return cause === 'noyade' ? this.river.blame(a) : undefined;
  }
}
