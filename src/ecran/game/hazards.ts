// Les pièges de La Fosse : la scie sur son rail, la presse, les trappes et leur levier.
import Phaser from 'phaser';
import { DEPTH, edges, floorDist, pt, quad, uv } from './geometry';
import type { Arena, Fighter } from './fighter';
import { audio } from '../audio/engine';

function makeTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists('saw')) {
    const g = scene.make.graphics({}, false);
    const c = 48, pts: Phaser.Math.Vector2[] = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2, r = i % 2 ? 36 : 46;
      pts.push(new Phaser.Math.Vector2(c + Math.cos(a) * r, c + Math.sin(a) * r));
    }
    g.fillStyle(0xd8dde8).fillPoints(pts, true);
    g.lineStyle(3, 0x1a0e06).strokePoints(pts, true);
    g.fillStyle(0x9aa3c0).fillCircle(c, c, 22);
    g.fillStyle(0x1a0e06).fillCircle(c, c, 8);
    g.lineStyle(2, 0xffffff, 0.6).beginPath().arc(c, c, 28, -2.4, -1.2).strokePath();
    g.generateTexture('saw', 96, 96);
    g.destroy();
  }
  if (!scene.textures.exists('crusher')) {
    const g = scene.make.graphics({}, false);
    g.fillStyle(0x6a7088).fillRoundedRect(4, 4, 172, 92, 8);
    g.fillStyle(0xffb347);
    for (let i = 0; i < 6; i++) g.fillPoints([
      new Phaser.Math.Vector2(14 + i * 30, 70), new Phaser.Math.Vector2(30 + i * 30, 70),
      new Phaser.Math.Vector2(44 + i * 30, 92), new Phaser.Math.Vector2(28 + i * 30, 92)], true);
    g.fillStyle(0xd8dde8).fillRect(10, 12, 160, 10);
    g.lineStyle(4, 0x1a0e06).strokeRoundedRect(4, 4, 172, 92, 8);
    g.generateTexture('crusher', 180, 100);
    g.destroy();
  }
}

/* ------------------------------------------------------------ scie */

class Saw {
  img: Phaser.GameObjects.Image;
  x: number;
  dir = 1;
  wait = 0;
  readonly y: number;
  active: boolean;

  constructor(scene: Phaser.Scene, readonly v: number, active: boolean, private speed: number) {
    this.y = pt(0, v).y;
    const [l, r] = edges(this.y);
    this.x = l + 60 + Math.random() * (r - l - 120);
    this.active = active;
    this.img = scene.add.image(this.x, this.y - 18, 'saw').setScale(0.95).setVisible(active);
  }

  update(dt: number, arena: Arena): void {
    if (!this.active) return;
    const [l, r] = edges(this.y);
    const speed = this.speed * (arena.sudden ? 1.7 : 1);
    if (this.wait > 0) this.wait -= dt;
    else {
      this.x += this.dir * speed * dt;
      if (this.x > r - 40) { this.x = r - 40; this.dir = -1; this.wait = 0.4; }
      if (this.x < l + 40) { this.x = l + 40; this.dir = 1; this.wait = 0.4; }
    }
    this.img.setPosition(this.x, this.y - 18 + Math.sin(arena.clock * 40) * 1.2).setRotation(this.img.rotation + this.dir * dt * 16).setDepth(DEPTH.actors + this.y + 2);
    for (const f of arena.fighters) {
      if (f.state !== 'alive' || f.z > 28 || f.heldBy) continue;
      if (Math.abs(f.y - this.y) < 24 && Math.abs(f.x - this.x) < 44) {
        arena.kill(f, { cause: 'scie', dirX: this.dir, dirY: 0 });
        arena.shake(0.012, 260);
      }
    }
  }
}

/* ------------------------------------------------------------ presse */

type CrushPhase = 'idle' | 'warn' | 'fall' | 'hold' | 'rise';

class Crusher {
  private phase: CrushPhase = 'idle';
  private t = 3.5;
  private tx = 0; private ty = 0;
  private block: Phaser.GameObjects.Image;
  private chain: Phaser.GameObjects.Graphics;
  private warn: Phaser.GameObjects.Ellipse;
  private mark: Phaser.GameObjects.Text;
  private h = 0; // hauteur du bloc au-dessus du sol

  constructor(scene: Phaser.Scene) {
    this.warn = scene.add.ellipse(0, 0, 170, 64, 0xc8102e, 0.25).setStrokeStyle(3, 0xff5a36).setDepth(DEPTH.traps + 0.5).setVisible(false);
    this.mark = scene.add.text(0, 0, '!', { fontFamily: "'Reggae One', sans-serif", fontSize: '40px', color: '#ffb347' })
      .setOrigin(0.5).setStroke('#141a3a', 6).setVisible(false);
    this.chain = scene.add.graphics().setVisible(false);
    this.block = scene.add.image(0, 0, 'crusher').setOrigin(0.5, 1).setVisible(false);
  }

  update(dt: number, arena: Arena): void {
    this.t -= dt;
    switch (this.phase) {
      case 'idle':
        if (this.t <= 0) this.aim(arena);
        break;
      case 'warn': {
        const k = 1 - this.t / 1.3;
        this.warn.setScale(0.5 + k * 0.5).setAlpha(0.4 + 0.6 * Math.abs(Math.sin(arena.clock * 12)));
        this.mark.setPosition(this.tx, this.ty - 230 + Math.sin(arena.clock * 10) * 6);
        if (this.t <= 0) { this.phase = 'fall'; this.t = 0.12; this.h = 420; this.show(true); }
        break;
      }
      case 'fall':
        this.h = Math.max(0, 420 * (this.t / 0.12));
        if (this.t <= 0) { this.h = 0; this.impact(arena); this.phase = 'hold'; this.t = 0.55; }
        break;
      case 'hold':
        if (this.t <= 0) { this.phase = 'rise'; this.t = 0.45; }
        break;
      case 'rise':
        this.h = 420 * (1 - this.t / 0.45);
        if (this.t <= 0) { this.show(false); this.phase = 'idle'; this.t = arena.sudden ? 1.4 : 3.6; }
        break;
    }
    if (this.phase === 'fall' || this.phase === 'hold' || this.phase === 'rise') {
      const by = this.ty - this.h;
      this.block.setPosition(this.tx, by + 22).setDepth(DEPTH.actors + this.ty + 40);
      this.chain.clear().lineStyle(8, 0x2a2a2a).lineBetween(this.tx, -20, this.tx, by - 70).setDepth(DEPTH.actors + this.ty + 39);
    }
  }

  private aim(arena: Arena): void {
    const alive = [...arena.fighters].filter((f) => f.state === 'alive');
    if (alive.length && Math.random() < 0.55) {
      const f = alive[Math.floor(Math.random() * alive.length)];
      this.tx = f.x; this.ty = f.y;
    } else {
      const p = pt(0.12 + Math.random() * 0.76, 0.12 + Math.random() * 0.76);
      this.tx = p.x; this.ty = p.y;
    }
    this.phase = 'warn';
    this.t = 1.3;
    arena.sfx('warn', this.tx);
    this.warn.setPosition(this.tx, this.ty).setVisible(true);
    this.mark.setVisible(true);
  }

  private show(v: boolean): void {
    this.block.setVisible(v);
    this.chain.setVisible(v);
    if (v) { this.warn.setVisible(false); this.mark.setVisible(false); }
  }

  private impact(arena: Arena): void {
    arena.shake(0.018, 320);
    arena.sfx('crush', this.tx);
    for (const f of arena.fighters) {
      if (f.state !== 'alive' || f.z > 60) continue;
      if (floorDist(f.x, f.y, this.tx, this.ty) < 80) arena.kill(f, { cause: 'presse' });
    }
  }
}

/* ------------------------------------------------------------ trappes et levier */

type TrapPhase = 'closed' | 'warn' | 'open';
export const TRAPS: [number, number, number, number][] = [
  [0.13, 0.62, 0.26, 0.86],
  [0.70, 0.16, 0.82, 0.38],
  [0.47, 0.50, 0.57, 0.68],
];

class Trapdoors {
  phase: TrapPhase = 'closed';
  private t = 7;
  private gfx: Phaser.GameObjects.Graphics;
  private lever: Phaser.GameObjects.Container;
  private handle: Phaser.GameObjects.Rectangle;
  private leverCd = 0;
  readonly leverPos = pt(0.06, 0.08);
  puller: { pid: string; t: number } | null = null;

  constructor(scene: Phaser.Scene) {
    this.gfx = scene.add.graphics().setDepth(DEPTH.traps);
    const base = scene.add.rectangle(0, 0, 40, 18, 0x6a7088).setStrokeStyle(3, 0x1a0e06);
    this.handle = scene.add.rectangle(0, -4, 7, 46, 0x2a2a2a).setOrigin(0.5, 1).setRotation(-0.5);
    const knob = scene.add.circle(0, 0, 9, 0xc8102e).setStrokeStyle(2, 0x1a0e06);
    const label = scene.add.text(0, 22, 'LEVIER', { fontFamily: "'Zen Maru Gothic', sans-serif", fontSize: '13px', fontStyle: 'bold', color: '#fff6e8' })
      .setOrigin(0.5, 0).setStroke('#141a3a', 4);
    this.lever = scene.add.container(this.leverPos.x, this.leverPos.y, [this.handle, knob, base, label]).setDepth(DEPTH.actors + this.leverPos.y);
    this.lever.setData('knob', knob);
    this.draw(0);
  }

  /** Tirer le levier : ouvre toutes les trappes tout de suite. */
  pull(pid: string, arena: Arena): boolean {
    if (this.leverCd > 0 || this.phase !== 'closed') return false;
    this.phase = 'warn';
    this.t = 0.45;
    this.leverCd = 6;
    this.puller = { pid, t: arena.clock };
    arena.sfx('lever', this.leverPos.x);
    arena.announce('Quelqu’un a tiré le levier !');
    return true;
  }

  isOpenAt(x: number, y: number): boolean {
    if (this.phase !== 'open') return false;
    const { u, v } = uv(x, y);
    return TRAPS.some(([u0, v0, u1, v1]) => u > u0 + 0.01 && u < u1 - 0.01 && v > v0 + 0.02 && v < v1 - 0.02);
  }

  update(dt: number, arena: Arena): void {
    this.t -= dt;
    this.leverCd = Math.max(0, this.leverCd - dt);
    if (this.t <= 0) {
      if (this.phase === 'closed') { this.phase = 'warn'; this.t = 1.2; arena.sfx('trapWarn'); }
      else if (this.phase === 'warn') { this.phase = 'open'; this.t = 2.4; arena.shake(0.004, 120); arena.sfx('trapOpen'); }
      else { this.phase = 'closed'; this.t = arena.sudden ? 3.5 : 7.5; }
    }
    const knob = this.lever.getData('knob') as Phaser.GameObjects.Arc;
    const rot = this.leverCd > 4.5 ? 0.5 : -0.5;
    this.handle.setRotation(rot);
    knob.setPosition(Math.sin(rot) * 46, -4 - Math.cos(rot) * 46);
    this.draw(arena.clock);

    if (this.phase === 'open') {
      for (const f of arena.fighters) {
        if (f.state === 'alive' && f.z === 0 && !f.heldBy && this.isOpenAt(f.x, f.y)) arena.startFall(f, 'trappe', true);
      }
    }
  }

  private draw(time: number): void {
    const g = this.gfx.clear();
    for (const [u0, v0, u1, v1] of TRAPS) {
      const q = quad(u0, v0, u1, v1);
      if (this.phase === 'open') {
        g.fillStyle(0x050308).fillPoints(q, true);
        g.lineStyle(3, 0x3a1e0c).strokePoints(q, true);
      } else {
        const jitter = this.phase === 'warn' ? Math.sin(time * 60) * 1.5 : 0;
        const qq = q.map((p) => ({ x: p.x + jitter, y: p.y }));
        g.fillStyle(0xb57a43).fillPoints(qq, true);
        const blink = this.phase === 'warn' && Math.sin(time * 18) > 0;
        g.lineStyle(blink ? 5 : 3, blink ? 0xff3b3b : 0x6b3a1c).strokePoints(qq, true);
        g.lineStyle(2, 0x8a5528, 0.8).lineBetween(qq[0].x, qq[0].y, qq[2].x, qq[2].y).lineBetween(qq[1].x, qq[1].y, qq[3].x, qq[3].y);
      }
    }
  }
}

/* ------------------------------------------------------------ ensemble */

export class Hazards {
  private saws: Saw[];
  private crusher: Crusher;
  readonly traps: Trapdoors;

  constructor(scene: Phaser.Scene) {
    makeTextures(scene);
    const g = scene.add.graphics().setDepth(DEPTH.groove);
    for (const v of [0.36, 0.78]) {
      const y = pt(0, v).y;
      const [l, r] = edges(y);
      g.fillStyle(0x3a1e0c, 0.85).fillRoundedRect(l + 24, y - 5, r - l - 48, 10, 5);
      g.fillStyle(0x1a0e06, 0.9).fillRoundedRect(l + 28, y - 2, r - l - 56, 4, 2);
    }
    this.saws = [new Saw(scene, 0.36, true, 250), new Saw(scene, 0.78, false, 300)];
    this.crusher = new Crusher(scene);
    this.traps = new Trapdoors(scene);
  }

  startSudden(): void {
    this.saws[1].active = true;
    this.saws[1].img.setVisible(true);
  }

  update(dt: number, arena: Arena): void {
    for (const s of this.saws) s.update(dt, arena);
    // sifflement des scies, un peu plus fort en mort subite
    const active = this.saws.filter((s) => s.active);
    const pan = active.length ? active[0].x / 640 - 1 : 0;
    audio.loop('saw', active.length * (arena.sudden ? 0.05 : 0.035), pan);
    this.crusher.update(dt, arena);
    this.traps.update(dt, arena);
  }

  /** Le levier est-il à portée de (x, y) ? */
  nearLever(f: Fighter): boolean {
    return floorDist(f.x, f.y, this.traps.leverPos.x, this.traps.leverPos.y) < 80;
  }
}
