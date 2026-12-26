// Les pièges de La Fosse : la scie sur son rail, la presse, les trappes et leur levier.
import Phaser from 'phaser';
import { DEPTH, floorDist, groundAt, randomFloorPoint } from './geometry';
import type { Arena, Fighter } from './fighter';
import type { DeathCause } from '../../shared/protocol';
import type { Stage } from './stage';
import { Traps, type Usable, type UseId } from './traps';
import { type LightSource, quality } from './lighting';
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
  wait = 7;
  readonly y: number;
  active: boolean;

  constructor(scene: Phaser.Scene, y: number, private l: number, private r: number, active: boolean, private speed: number) {
    this.y = y;
    this.x = l + 60; // garée au bout du rail, elle démarre après quelques secondes
    this.active = active;
    this.img = scene.add.image(this.x, this.y - 26, 'saw').setScale(1.45).setVisible(active);
    if (quality.high) this.img.preFX?.addGlow(0xff7a3a, 2, 0, false, 0.1, 8);
  }

  update(dt: number, arena: Arena): void {
    if (!this.active) return;
    const { l, r } = this;
    const speed = this.speed * (arena.sudden ? 1.7 : 1);
    if (this.wait > 0) this.wait -= dt;
    else {
      this.x += this.dir * speed * dt;
      if (this.x > r - 60) { this.x = r - 60; this.dir = -1; this.wait = 0.4; }
      if (this.x < l + 60) { this.x = l + 60; this.dir = 1; this.wait = 0.4; }
    }
    this.img.setPosition(this.x, this.y - 26 + Math.sin(arena.clock * 40) * 1.2).setRotation(this.img.rotation + this.dir * dt * 16).setDepth(DEPTH.actors + this.y + 2);
    for (const f of arena.fighters) {
      if (f.state !== 'alive' || f.z > 28 || f.heldBy) continue;
      if (Math.abs(f.y - this.y) < 30 && Math.abs(f.x - this.x) < 64) {
        if (f.dmg < 35) {
          // encore frais : grosse entaille et projection, pas la mort
          if (f.stun > 0.2) continue;
          arena.knock(f, this.dir * 0.5, f.y >= this.y ? 1 : -1, 38, 420, null, 380);
          arena.bleed(f.x, f.y - 50, 40);
          arena.sfx('cut', f.x, 0.8);
        } else arena.kill(f, { cause: 'scie', dirX: this.dir, dirY: 0 });
        arena.shake(0.012, 260);
      }
    }
  }
}

/* ------------------------------------------------------------ presse */

type CrushPhase = 'idle' | 'warn' | 'fall' | 'hold' | 'rise';

class Crusher {
  private phase: CrushPhase = 'idle';
  private lastPid = '';
  private t = 10;    // un peu de répit au début de la manche
  private tx = 0; private ty = 0; private th = 0; // cible et hauteur du sol visé
  private block: Phaser.GameObjects.Image;
  private chain: Phaser.GameObjects.Graphics;
  private warn: Phaser.GameObjects.Ellipse;
  private mark: Phaser.GameObjects.Text;
  private h = 0; // hauteur du bloc au-dessus du sol

  constructor(scene: Phaser.Scene) {
    this.warn = scene.add.ellipse(0, 0, 200, 124, 0xc8102e, 0.25).setStrokeStyle(4, 0xff5a36).setDepth(DEPTH.traps + 0.5).setVisible(false);
    this.mark = scene.add.text(0, 0, '!', { fontFamily: "'Reggae One', sans-serif", fontSize: '64px', color: '#ffb347' })
      .setOrigin(0.5).setStroke('#141a3a', 6).setVisible(false);
    this.chain = scene.add.graphics().setVisible(false);
    this.block = scene.add.image(0, 0, 'crusher').setOrigin(0.5, 1).setScale(1.5).setVisible(false);
  }

  update(dt: number, arena: Arena): void {
    this.t -= dt;
    switch (this.phase) {
      case 'idle':
        if (this.t <= 0) this.aim(arena);
        break;
      case 'warn': {
        const k = 1 - this.t / 1.5;
        this.warn.setScale(0.5 + k * 0.5).setAlpha(0.4 + 0.6 * Math.abs(Math.sin(arena.clock * 12)));
        this.mark.setPosition(this.tx, this.ty - this.th - 300 + Math.sin(arena.clock * 10) * 6);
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
        if (this.t <= 0) { this.show(false); this.phase = 'idle'; this.t = arena.sudden ? 1.6 : 5; }
        break;
    }
    if (this.phase === 'fall' || this.phase === 'hold' || this.phase === 'rise') {
      const by = this.ty - this.th - this.h;
      this.block.setPosition(this.tx, by + 33).setDepth(DEPTH.actors + this.ty + 40);
      this.chain.clear().lineStyle(12, 0x2a2a2a).lineBetween(this.tx, by - 1200, this.tx, by - 110).setDepth(DEPTH.actors + this.ty + 39);
    }
  }

  threatens(x: number, y: number): boolean { return this.phase === 'warn' && floorDist(x, y, this.tx, this.ty) < 130; }

  private aim(arena: Arena): void {
    const alive = [...arena.fighters].filter((f) => f.state === 'alive');
    // jamais deux fois de suite la même personne
    const others = alive.filter((f) => f.pid !== this.lastPid);
    this.lastPid = '';
    if (others.length && Math.random() < 0.45) {
      const f = others[Math.floor(Math.random() * others.length)];
      this.lastPid = f.pid;
      this.tx = f.x; this.ty = f.y;
    } else {
      const p = randomFloorPoint(['court', 'court', 'alley', 'entry', 'veranda']);
      this.tx = p.x; this.ty = p.y;
    }
    this.th = Math.max(0, groundAt(this.tx, this.ty).h);
    this.phase = 'warn';
    this.t = 1.5;
    arena.sfx('warn', this.tx);
    this.warn.setPosition(this.tx, this.ty - this.th).setVisible(true);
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
      if (f.state !== 'alive' || f.z - this.th > 60 || f.z < this.th - 30) continue;
      if (floorDist(f.x, f.y, this.tx, this.ty) < 95) arena.kill(f, { cause: 'presse' });
    }
  }
}

/* ------------------------------------------------------------ trappes et levier */

type TrapPhase = 'closed' | 'warn' | 'open';
/** Trappes de la cour : [x0, y0, x1, y1] au sol. */
export const TRAPS: [number, number, number, number][] = [
  [700, 860, 900, 1040],
  [1500, 570, 1700, 720],
  [1240, 1130, 1440, 1250],
];
export const SAW_LANES = [760, 1100];

class Trapdoors {
  phase: TrapPhase = 'closed';
  private t = 12;
  private gfx: Phaser.GameObjects.Graphics;
  private lever: Phaser.GameObjects.Container;
  private handle: Phaser.GameObjects.Rectangle;
  private leverCd = 0;
  readonly leverPos = { x: 620, y: 560 };
  puller: { pid: string; t: number } | null = null;

  constructor(scene: Phaser.Scene) {
    this.gfx = scene.add.graphics().setDepth(DEPTH.traps);
    const base = scene.add.rectangle(0, 0, 40, 18, 0x6a7088).setStrokeStyle(3, 0x1a0e06);
    this.handle = scene.add.rectangle(0, -4, 7, 46, 0x2a2a2a).setOrigin(0.5, 1).setRotation(-0.5);
    const knob = scene.add.circle(0, 0, 9, 0xc8102e).setStrokeStyle(2, 0x1a0e06);
    const label = scene.add.text(0, 22, 'LEVIER', { fontFamily: "'Zen Maru Gothic', sans-serif", fontSize: '13px', fontStyle: 'bold', color: '#fff6e8' })
      .setOrigin(0.5, 0).setStroke('#141a3a', 4);
    this.lever = scene.add.container(this.leverPos.x, this.leverPos.y, [this.handle, knob, base, label]).setDepth(DEPTH.actors + this.leverPos.y).setScale(1.4);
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
    return TRAPS.some(([x0, y0, x1, y1]) => x > x0 + 8 && x < x1 - 8 && y > y0 + 8 && y < y1 - 8);
  }

  update(dt: number, arena: Arena): void {
    this.t -= dt;
    this.leverCd = Math.max(0, this.leverCd - dt);
    if (this.t <= 0) {
      if (this.phase === 'closed') { this.phase = 'warn'; this.t = 1.5; arena.sfx('trapWarn'); }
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
    for (const [x0, y0, x1, y1] of TRAPS) {
      const w = x1 - x0, h = y1 - y0, mx = (x0 + x1) / 2;
      // cadre de fer et bandes de danger, toujours visibles
      g.fillStyle(0x2a2630).fillRect(x0 - 10, y0 - 10, w + 20, h + 20);
      const blink = this.phase === 'warn' && Math.sin(time * 18) > 0;
      for (let k = 0; k < (w + h) * 2; k += 24) {
        const color = (k / 24) % 2 ? 0x1a0e06 : blink ? 0xff3b3b : 0xffb347;
        g.fillStyle(color);
        if (k < w) g.fillRect(x0 + k, y0 - 8, 12, 5).fillRect(x1 - k - 12, y1 + 3, 12, 5);
        else if (k < w + h) { const t = k - w; g.fillRect(x1 + 3, y0 + t, 5, 12).fillRect(x0 - 8, y1 - t - 12, 5, 12); }
      }
      if (this.phase === 'open') {
        // le trou : un puits qui rougeoie tout au fond, les battants pendent dedans
        g.fillStyle(0x050308).fillRect(x0, y0, w, h);
        g.fillStyle(0x5a0a14, 0.6).fillEllipse(mx, y0 + h * 0.65, w * 0.6, h * 0.35);
        g.fillStyle(0xc8102e, 0.25).fillEllipse(mx, y0 + h * 0.65, w * 0.3, h * 0.18);
        g.fillStyle(0x3a2412).fillRect(x0, y0, w, 14).fillRect(x0, y1 - 10, w, 10);
      } else {
        const jitter = this.phase === 'warn' ? Math.sin(time * 60) * 2 : 0;
        for (const [a, b] of [[x0, mx], [mx, x1]]) {
          const ax = a + jitter;
          g.fillStyle(0x4a2a14).fillRect(ax, y0, b - a, h);
          for (let x = ax + 6; x < ax + (b - a); x += 18) g.fillStyle(0x3a2010).fillRect(x, y0, 2, h); // planches
          g.fillStyle(0x6b6577);
          for (const yy of [y0 + h * 0.22, y0 + h * 0.72]) {
            g.fillRect(ax + 4, yy, b - a - 8, 9);                                     // ferrures
            g.fillStyle(0x9aa3c0).fillCircle(ax + 10, yy + 4.5, 2.5).fillCircle(ax + (b - a) - 10, yy + 4.5, 2.5);
            g.fillStyle(0x6b6577);
          }
        }
        g.fillStyle(0x1a0e06).fillRect(mx - 2 + jitter, y0, 4, h);
        g.fillStyle(0xc8102e, 0.9).fillCircle(mx + jitter, y0 + h / 2, 7); // poignée
      }
    }
  }

}

/* ------------------------------------------------------------ ensemble */

export class Hazards {
  private saws: Saw[];
  private crusher: Crusher;
  readonly traps: Trapdoors;
  private more: Traps;
  private usables: Usable[];

  constructor(scene: Phaser.Scene, stage: Stage) {
    makeTextures(scene);
    const g = scene.add.graphics().setDepth(DEPTH.groove);
    const l = 620, r = 2180;
    for (const y of SAW_LANES) {
      g.fillStyle(0x1a0e06, 0.85).fillRoundedRect(l, y - 8, r - l, 16, 8);
      g.fillStyle(0x6b6577, 0.9).fillRoundedRect(l + 4, y - 3, r - l - 8, 6, 3);
      g.fillStyle(0xffb347, 0.8);
      for (let x = l + 20; x < r; x += 60) g.fillTriangle(x, y - 14, x + 16, y - 14, x + 8, y - 9); // bandes de danger
    }
    this.saws = [new Saw(scene, SAW_LANES[0], l, r, true, 280), new Saw(scene, SAW_LANES[1], l, r, false, 320)];
    this.crusher = new Crusher(scene);
    this.traps = new Trapdoors(scene);
    this.more = new Traps(scene, stage);
    const lever = this.traps.leverPos;
    this.usables = [
      { ...lever, h: 0, verb: 'levier', use: (pid, a) => this.traps.pull(pid, a) },
      ...this.more.usables,
    ];
  }

  startSudden(): void {
    this.saws[1].active = true;
    this.saws[1].img.setVisible(true);
  }

  update(dt: number, arena: Arena): void {
    for (const s of this.saws) s.update(dt, arena);
    // sifflement des scies, un peu plus fort en mort subite
    const active = this.saws.filter((s) => s.active);
    const pan = active.length ? active[0].x / 1400 - 1 : 0;
    audio.loop('saw', active.length * (arena.sudden ? 0.05 : 0.035), pan);
    this.crusher.update(dt, arena);
    this.traps.update(dt, arena);
    this.more.update(dt, arena);
  }

  /** Les lumières des pièges (roue de feu…). */
  lights(out: LightSource[]): void {
    this.more.lights(out);
  }

  /**
   * « Agir » près d'un levier, du gong ou d'un bouton. null : rien à portée ;
   * '' : à portée mais pas prêt ; sinon le mécanisme actionné (pour le commentateur).
   */
  interact(f: Fighter, arena: Arena, ghost: boolean): UseId | '' | null {
    let near: '' | null = null;
    for (const u of this.usables) {
      if (floorDist(f.x, f.y, u.x, u.y) > 80) continue;
      if (!ghost && Math.abs(Math.max(0, groundAt(f.x, f.y).h) - u.h) > 30) continue;
      if (u.use(f.pid, arena)) return u.verb;
      near = '';
    }
    return near;
  }

  /** Un danger mortel tout près de ce point ? (les personnages prennent peur) */
  threat(x: number, y: number): boolean {
    return this.crusher.threatens(x, y) || this.saws.some((s) => s.active && Math.abs(s.y - y) < 70 && Math.abs(s.x - x) < 210)
      || (this.traps.phase === 'warn' && TRAPS.some(([x0, y0, x1, y1]) => x > x0 && x < x1 && y > y0 && y < y1));
  }

  /** Le joueur qui a déclenché le piège responsable de cette mort, s'il y en a un. */
  blame(cause: DeathCause, victim: string, clock: number, arena: Arena): string | undefined {
    const p = this.traps.puller;
    if (cause === 'trappe' && p && clock - p.t < 4 && p.pid !== victim) return p.pid;
    const b = this.more.blame(cause, arena);
    return b !== victim ? b : undefined;
  }
}
