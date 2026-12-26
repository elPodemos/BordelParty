// Événements d'arène : l'estrade ne rétrécit pas, mais le matsuri part en vrille de temps en temps.
import Phaser from 'phaser';
import { DEPTH, REGIONS, VIEW_H, VIEW_W, groundAt, isFloor, randomFloorPoint } from './geometry';
import type { Fighter } from './fighter';
import { audio, type Sfx } from '../audio/engine';

export type EventId = 'vent' | 'sake' | 'lune' | 'lanternes' | 'armes';

/** Ce que les événements changent dans la physique ; la scène les lit à chaque image. */
export interface Mods {
  windX: number;     // poussée horizontale (px/s)
  slippery: boolean; // saké renversé : on glisse
  gravity: number;   // multiplicateur de gravité (pleine lune < 1)
}

export interface EventApi {
  readonly fighters: Iterable<Fighter>;
  announce(text: string): void;
  say(text: string): void;
  sfx(name: Sfx, x?: number, vol?: number): void;
  shake(intensity: number, ms?: number): void;
  popText(x: number, y: number, text: string, color?: string): void;
  dropWeapons(n: number): void;
  /** Souffle : projette ceux qui sont autour de (x, y). */
  blast(x: number, y: number, radius: number, dmg: number, base: number): void;
  setEventLabel(text: string | null): void;
}

const INFO: Record<EventId, { banner: string; line: string; dur: number }> = {
  vent: { banner: 'VENT DIVIN', line: 'Kamikaze ! Un vent divin balaie l’estrade. Accrochez-vous.', dur: 7 },
  sake: { banner: 'SAKÉ RENVERSÉ', line: 'Quelqu’un a renversé le saké. Ça glisse, ça glisse !', dur: 9 },
  lune: { banner: 'PLEINE LUNE', line: 'Pleine lune : la gravité part en vacances. Les coups envoient très loin.', dur: 9 },
  lanternes: { banner: 'PLUIE DE LANTERNES', line: 'Les lanternes se décrochent ! Regardez en l’air.', dur: 6 },
  armes: { banner: 'LIVRAISON D’ARMES', line: 'Livraison d’armes ! Servez-vous, c’est gratuit.', dur: 0 },
};

interface Lantern { x: number; y: number; gh: number; h: number; warn: number; ring: Phaser.GameObjects.Ellipse; img: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Ellipse }

function makeLantern(scene: Phaser.Scene): void {
  if (scene.textures.exists('lantern')) return;
  const g = scene.make.graphics({}, false);
  g.fillStyle(0xff5a36, 0.35).fillCircle(30, 40, 30);
  g.fillStyle(0xc8102e).fillEllipse(30, 40, 40, 48);
  g.lineStyle(2, 0x6b0010);
  for (const dx of [-12, 0, 12]) g.beginPath().arc(30 + dx * 0.2, 40, 20, -1.2, 1.2).strokePath();
  g.lineStyle(1.5, 0x6b0010);
  for (let y = 26; y <= 54; y += 7) g.lineBetween(14, y, 46, y);
  g.fillStyle(0xffd166, 0.55).fillEllipse(30, 40, 16, 26);
  g.fillStyle(0x1a0e06).fillRect(20, 14, 20, 6).fillRect(20, 60, 20, 6);
  g.lineStyle(2, 0x1a0e06).lineBetween(30, 2, 30, 14);
  g.generateTexture('lantern', 60, 70);
  g.destroy();
}

export class ArenaEvents {
  readonly mods: Mods = { windX: 0, slippery: false, gravity: 1 };
  private current: EventId | null = null;
  private last: EventId | null = null;
  private t = 0;           // temps restant de l'événement en cours
  private nextT = 24;      // premier événement après 24 s
  private lanterns: Lantern[] = [];
  private lanternT = 0;
  private fx: Phaser.GameObjects.Graphics;
  private overlay: Phaser.GameObjects.Graphics;
  private streaks: { x: number; y: number; len: number; sp: number }[] = [];
  private fade = 0;
  private windDir = 1;
  private shines: { x: number; y: number }[] = [];

  constructor(private scene: Phaser.Scene, hud: Phaser.Scene) {
    makeLantern(scene);
    this.overlay = scene.add.graphics().setDepth(DEPTH.decals + 0.9);
    this.fx = hud.add.graphics().setDepth(-1); // à l'écran, sous l'interface
    for (let i = 0; i < 34; i++) this.streaks.push({ x: Math.random() * VIEW_W, y: 60 + Math.random() * (VIEW_H - 120), len: 30 + Math.random() * 70, sp: 0.7 + Math.random() * 0.6 });
  }

  private ensureShines(): void {
    if (!this.shines.length) for (let i = 0; i < 18; i++) this.shines.push(randomFloorPoint(['court', 'alley', 'entry', 'veranda']));
  }

  update(dt: number, api: EventApi, fighting: boolean, sudden: boolean, clock: number): void {
    if (fighting) {
      if (this.current) {
        this.t -= dt;
        api.setEventLabel(`${INFO[this.current].banner} · ${Math.max(0, Math.ceil(this.t))} s`);
        if (this.t <= 0) this.finish(api);
      } else {
        this.nextT -= dt;
        if (this.nextT <= 0) this.start(api);
      }
    }

    // lanternes en chute
    if (this.current === 'lanternes' && fighting) {
      this.lanternT -= dt;
      if (this.lanternT <= 0) { this.lanternT = 0.55 + Math.random() * 0.35; this.spawnLantern(api); }
    }
    for (const l of this.lanterns) {
      if (l.warn > 0) {
        l.warn -= dt;
        l.ring.setScale(0.6 + (1 - l.warn) * 0.4).setAlpha(0.5 + 0.5 * Math.abs(Math.sin(clock * 10)));
        if (l.warn <= 0) { l.img.setVisible(true); l.shadow.setVisible(true); api.sfx('whistle', l.x, 0.7); }
        continue;
      }
      l.h -= 900 * dt;
      l.img.setPosition(l.x, l.y - l.gh - Math.max(l.h, 0) - 30).setDepth(DEPTH.actors + l.y + 1).setAngle(Math.sin(clock * 8 + l.x) * 10);
      l.shadow.setScale(1 - Math.min(Math.max(l.h, 0), 500) / 600);
      if (l.h <= 0) this.impact(l, api);
    }
    this.lanterns = this.lanterns.filter((l) => l.h > 0);

    // ambiance visuelle
    const target = this.current && this.current !== 'armes' && this.current !== 'lanternes' ? 1 : 0;
    this.fade += (target - this.fade) * Math.min(1, dt * 3);
    this.draw(dt, clock);

    // le vent s'entend
    audio.loop('wind', this.current === 'vent' ? 0.35 : 0, this.windDir * 0.8);
    if (sudden && this.nextT > 16 && !this.current) this.nextT = 12 + Math.random() * 5;
  }

  private start(api: EventApi): void {
    const pool: EventId[] = ['vent', 'sake', 'lune', 'lanternes', 'armes'];
    const opts = pool.filter((e) => e !== this.last);
    const id = opts[Math.floor(Math.random() * opts.length)];
    this.current = id;
    this.last = id;
    this.t = INFO[id].dur;
    const dir = Math.random() < 0.5 ? -1 : 1;
    let banner = INFO[id].banner;
    switch (id) {
      case 'vent': this.mods.windX = dir * 110; this.windDir = dir; banner += dir < 0 ? '  ←' : '  →'; break;
      case 'sake': this.mods.slippery = true; break;
      case 'lune': this.mods.gravity = 0.38; break;
      case 'lanternes': this.lanternT = 0.4; break;
      case 'armes': api.dropWeapons(4); break;
    }
    api.announce(banner);
    api.say(INFO[id].line);
    api.sfx('event');
    if (INFO[id].dur === 0) this.finish(api);
  }

  private finish(api: EventApi): void {
    this.current = null;
    this.mods.windX = 0;
    this.mods.slippery = false;
    this.mods.gravity = 1;
    this.nextT = 22 + Math.random() * 12;
    api.setEventLabel(null);
  }

  private spawnLantern(api: EventApi): void {
    // une sur deux vise un joueur vivant
    const alive = [...api.fighters].filter((f) => f.state === 'alive');
    let x: number, y: number;
    if (alive.length && Math.random() < 0.5) {
      const f = alive[Math.floor(Math.random() * alive.length)];
      x = f.x; y = f.y;
    } else {
      const p = randomFloorPoint();
      x = p.x; y = p.y;
    }
    const gh = Math.max(0, groundAt(x, y).h);
    const ring = this.scene.add.ellipse(x, y - gh, 150, 56, 0xff8c42, 0.2).setStrokeStyle(3, 0xffb347).setDepth(DEPTH.traps + 0.5);
    const shadow = this.scene.add.ellipse(x, y - gh, 50, 16, 0x000000, 0.35).setDepth(DEPTH.decals + 0.6).setVisible(false);
    const img = this.scene.add.image(x, -60, 'lantern').setVisible(false);
    this.lanterns.push({ x, y, gh, h: 620, warn: 1.0, ring, img, shadow });
  }

  private impact(l: Lantern, api: EventApi): void {
    l.ring.destroy(); l.img.destroy(); l.shadow.destroy();
    api.sfx('fire', l.x);
    api.shake(0.008, 160);
    const sy = l.y - l.gh;
    api.popText(l.x, sy - 80, 'ボッ', '#ff8c42');
    // gerbe de flammes
    for (let i = 0; i < 10; i++) {
      const c = this.scene.add.circle(l.x + (Math.random() - 0.5) * 50, sy - 10, 8 + Math.random() * 10, Math.random() < 0.5 ? 0xff8c42 : 0xffd166, 0.9).setDepth(DEPTH.overlay - 6);
      this.scene.tweens.add({ targets: c, y: c.y - 60 - Math.random() * 60, x: c.x + (Math.random() - 0.5) * 60, scale: 0.2, alpha: 0, duration: 500 + Math.random() * 400, onComplete: () => c.destroy() });
    }
    if (isFloor(l.x, l.y)) {
      const scorch = this.scene.add.ellipse(l.x, sy, 70, 24, 0x1a0e06, 0.45).setDepth(DEPTH.decals + 0.1);
      this.scene.tweens.add({ targets: scorch, alpha: 0, delay: 6000, duration: 2000, onComplete: () => scorch.destroy() });
    }
    api.blast(l.x, l.y, 80, 14, 620);
  }

  private draw(dt: number, clock: number): void {
    const o = this.overlay.clear();
    const fx = this.fx.clear();
    if (this.fade < 0.02) return;
    const a = this.fade;
    const shown = this.current ?? this.last; // après la fin, l'effet s'estompe
    if (shown === 'sake') {
      // flaque de saké : reflets bleutés sur l'estrade
      this.ensureShines();
      for (const r of REGIONS) {
        if (!r.flat || r.off || r.kind === 'water' || r.kind === 'onsen' || r.h1 !== undefined) continue;
        o.fillStyle(0x9fd8ff, 0.16 * a).fillRect(r.x0, r.y0 - r.h, r.x1 - r.x0, r.y1 - r.y0);
      }
      o.fillStyle(0xffffff, 0.22 * a);
      for (const [i, p] of this.shines.entries()) {
        o.fillEllipse(p.x + Math.sin(clock * 0.5 + i) * 20, p.y - Math.max(0, groundAt(p.x, p.y).h), 90, 9);
      }
    }
    if (shown === 'lune') {
      fx.fillStyle(0xbfd0ff, 0.08 * a).fillRect(0, 0, VIEW_W, VIEW_H);
      fx.fillStyle(0xffffff, 0.6 * a);
      for (let i = 0; i < 24; i++) {
        const x = (i * 211) % VIEW_W, y = 60 + ((i * 97 + clock * 20 * (1 + (i % 3))) % (VIEW_H - 120));
        fx.fillCircle(x, VIEW_H - y, 1.5 + (i % 3));
      }
    }
    if (shown === 'vent') {
      const dir = this.windDir;
      fx.lineStyle(2, 0xfff6e8, 0.35 * a);
      for (const s of this.streaks) {
        s.x += dir * 900 * s.sp * dt;
        if (s.x > VIEW_W + 100) s.x = -100;
        if (s.x < -100) s.x = VIEW_W + 100;
        fx.lineBetween(s.x, s.y, s.x - dir * s.len, s.y);
      }
    }
  }

  clear(): void {
    for (const l of this.lanterns) { l.ring.destroy(); l.img.destroy(); l.shadow.destroy(); }
    this.lanterns = [];
    audio.loop('wind', 0);
  }
}
