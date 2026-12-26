// Les armes de La Fosse : elles tombent du ciel, on les ramasse avec « Agir », on frappe avec « Coup ».
import Phaser from 'phaser';
import { DEPTH, floorDist, groundAt, isFloor, randomFloorPoint } from './geometry';
import { SAW_LANES, TRAPS } from './hazards';
import type { Arena, Fighter } from './fighter';
import type { Gore } from './gore';
import { audio } from '../audio/engine';

export type WeaponId = 'batte' | 'poele' | 'tronco' | 'fusil' | 'grenade' | 'harpon';

export const WEAPONS: Record<WeaponId, { name: string; uses: number; weight: number }> = {
  batte: { name: 'Batte cloutée', uses: 8, weight: 3 },
  poele: { name: 'Poêle', uses: 10, weight: 3 },
  tronco: { name: 'Tronçonneuse', uses: 5, weight: 1.1 },  // secondes d'essence
  fusil: { name: 'Fusil à pompe', uses: 3, weight: 1.4 },
  grenade: { name: 'Grenade', uses: 1, weight: 2 },
  harpon: { name: 'Harpon', uses: 2, weight: 2 },
};

/** Ce que la scène doit fournir aux armes. */
export interface Combat extends Arena {
  readonly gore: Gore;
  hit(o: Fighter, by: Fighter, dx: number, dy: number, dmg: number, base: number): void;
  setWeapon(f: Fighter, w: WeaponId | null, ammo?: number): void;
}

const INK = 0x1a0e06;
const V2 = (x: number, y: number) => new Phaser.Math.Vector2(x, y);

/** Textures dessinées une fois. Le manche est à gauche, l'arme pointe vers la droite. */
function makeTextures(scene: Phaser.Scene): void {
  const make = (key: string, w: number, h: number, draw: (g: Phaser.GameObjects.Graphics) => void) => {
    if (scene.textures.exists(key)) return;
    const g = scene.make.graphics({}, false);
    draw(g);
    g.generateTexture(key, w, h);
    g.destroy();
  };
  make('w-batte', 80, 28, (g) => {
    g.fillStyle(0x9aa3c0);
    for (let i = 0; i < 5; i++) {
      const x = 44 + i * 7;
      g.fillTriangle(x, 8, x + 3, 1, x + 5, 8).fillTriangle(x, 20, x + 3, 27, x + 5, 20);
    }
    g.fillStyle(0xd9a25e).fillPoints([V2(4, 11), V2(30, 9), V2(76, 6), V2(78, 14), V2(76, 22), V2(30, 19), V2(4, 17)], true);
    g.lineStyle(2, INK).strokePoints([V2(4, 11), V2(30, 9), V2(76, 6), V2(78, 14), V2(76, 22), V2(30, 19), V2(4, 17)], true);
    g.fillStyle(0x3a1e0c).fillRect(4, 11, 22, 6);
    g.fillStyle(0xd8001f, 0.85).fillCircle(66, 12, 3).fillCircle(58, 17, 2);
  });
  make('w-poele', 76, 44, (g) => {
    g.fillStyle(0x2a2a2a).fillRoundedRect(2, 19, 34, 7, 3);
    g.lineStyle(2, INK).strokeRoundedRect(2, 19, 34, 7, 3);
    g.fillStyle(0x3a3f55).fillCircle(54, 22, 20);
    g.lineStyle(2.5, INK).strokeCircle(54, 22, 20);
    g.fillStyle(0x5a6080).fillCircle(54, 22, 14);
    g.lineStyle(2, 0xffffff, 0.35).beginPath().arc(54, 22, 10, -2.4, -1.4).strokePath();
  });
  make('w-tronco', 92, 34, (g) => {
    g.fillStyle(0x9aa3c0).fillRoundedRect(34, 12, 56, 12, 6);
    g.fillStyle(INK);
    for (let x = 38; x < 88; x += 6) g.fillTriangle(x, 12, x + 3, 8, x + 6, 12).fillTriangle(x, 24, x + 3, 28, x + 6, 24);
    g.lineStyle(2, INK).strokeRoundedRect(34, 12, 56, 12, 6);
    g.fillStyle(0xff8c42).fillRoundedRect(2, 8, 36, 22, 6);
    g.lineStyle(2.5, INK).strokeRoundedRect(2, 8, 36, 22, 6);
    g.lineStyle(4, 0x2a2a2a).beginPath().arc(16, 8, 9, Math.PI, 0).strokePath();
    g.fillStyle(0x141a3a).fillRect(8, 15, 14, 3);
  });
  make('w-fusil', 96, 24, (g) => {
    g.fillStyle(0x7a4a24).fillPoints([V2(2, 14), V2(28, 8), V2(32, 8), V2(32, 16), V2(10, 22), V2(2, 20)], true);
    g.lineStyle(2, INK).strokePoints([V2(2, 14), V2(28, 8), V2(32, 8), V2(32, 16), V2(10, 22), V2(2, 20)], true);
    g.fillStyle(0x3a3f55).fillRect(30, 6, 24, 10);
    g.fillStyle(0x2a2a2a).fillRect(52, 6, 42, 4).fillRect(52, 11, 42, 4);
    g.lineStyle(1.5, INK).strokeRect(30, 6, 64, 10);
    g.fillStyle(0xb57a43).fillRoundedRect(58, 13, 16, 7, 2);
    g.lineStyle(1.5, INK).strokeRoundedRect(58, 13, 16, 7, 2);
  });
  make('w-grenade', 30, 34, (g) => {
    g.fillStyle(0x4f6b2a).fillEllipse(15, 21, 22, 24);
    g.lineStyle(2, INK).strokeEllipse(15, 21, 22, 24);
    g.lineStyle(1.5, 0x2e4018).lineBetween(5, 21, 25, 21).lineBetween(15, 10, 15, 32);
    g.fillStyle(0x9aa3c0).fillRect(10, 5, 10, 6).fillRect(18, 3, 9, 3);
    g.lineStyle(2, 0xffd166).strokeCircle(7, 6, 4);
  });
  make('w-harpon', 100, 20, (g) => {
    g.fillStyle(0x9aa3c0).fillRect(4, 8, 82, 4);
    g.fillStyle(0xc8102e).fillTriangle(84, 2, 98, 10, 84, 18);
    g.lineStyle(1.5, INK).strokeTriangle(84, 2, 98, 10, 84, 18);
    g.fillStyle(0x7a4a24).fillRoundedRect(8, 5, 24, 10, 3);
    g.fillStyle(0x3a3f55).fillCircle(30, 15, 5);
    g.lineStyle(1.5, INK).strokeCircle(30, 15, 5);
  });
  make('w-spear', 40, 12, (g) => {
    g.fillStyle(0x9aa3c0).fillRect(0, 5, 28, 3);
    g.fillStyle(0xc8102e).fillTriangle(26, 0, 40, 6, 26, 12);
  });
}

export function weaponTexture(w: WeaponId): string { return `w-${w}`; }

interface Item { w: WeaponId; x: number; y: number; z: number; gh: number; vz: number; img: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Ellipse; glow: Phaser.GameObjects.Ellipse; t: number }
interface Grenade { x: number; y: number; z: number; vx: number; vy: number; vz: number; fuse: number; owner: Fighter; img: Phaser.GameObjects.Image; shadow: Phaser.GameObjects.Ellipse; falling: boolean }
interface Spear { x: number; y: number; z: number; dir: number; dy: number; dist: number; owner: Fighter; img: Phaser.GameObjects.Image; rope: Phaser.GameObjects.Graphics; done: number }

export class Armory {
  private items: Item[] = [];
  private grenades: Grenade[] = [];
  private spears: Spear[] = [];
  private spawnT = 5;
  private sawTick = new Map<string, number>();
  private grind = new Map<string, number>();  // temps passé sous une lame

  constructor(private scene: Phaser.Scene) {
    makeTextures(scene);
  }

  /* ------------------------------------------------------------ objets au sol */

  private randomWeapon(): WeaponId {
    const ids = Object.keys(WEAPONS) as WeaponId[];
    let r = Math.random() * ids.reduce((s, id) => s + WEAPONS[id].weight, 0);
    for (const id of ids) { r -= WEAPONS[id].weight; if (r <= 0) return id; }
    return 'batte';
  }

  private freeSpot(): { x: number; y: number } {
    for (let i = 0; i < 30; i++) {
      const p = randomFloorPoint();
      if (SAW_LANES.some((y) => Math.abs(p.y - y) < 50)) continue;
      if (TRAPS.some(([x0, y0, x1, y1]) => p.x > x0 - 30 && p.x < x1 + 30 && p.y > y0 - 30 && p.y < y1 + 30)) continue;
      return p;
    }
    return { x: 1400, y: 900 };
  }

  /** z : hauteur de départ au-dessus du sol. */
  drop(w: WeaponId, x: number, y: number, z = 520): void {
    if (!isFloor(x, y)) { const p = this.freeSpot(); x = p.x; y = p.y; }
    const gh = Math.max(0, groundAt(x, y).h);
    const shadow = this.scene.add.ellipse(x, y - gh, 44, 12, 0x000000, 0.3).setDepth(DEPTH.decals + 0.6);
    const glow = this.scene.add.ellipse(x, y - gh, 70, 24, 0xffb347, 0.28).setStrokeStyle(2, 0xffd166, 0.9).setDepth(DEPTH.decals + 0.7);
    const img = this.scene.add.image(x, y - gh - z, weaponTexture(w)).setScale(0.85).setAngle(-12);
    this.items.push({ w, x, y, z: gh + z, gh, vz: 0, img, shadow, glow, t: Math.random() * 6 });
  }

  /** Livraison d'armes : plusieurs objets tombent d'un coup, sans tenir compte du maximum. */
  rain(n: number): void {
    for (let i = 0; i < n; i++) {
      const p = this.freeSpot();
      this.drop(this.randomWeapon(), p.x, p.y, 520 + i * 180);
    }
  }

  /** Ramasser l'objet le plus proche. Renvoie false s'il n'y a rien à portée. */
  pickup(f: Fighter, c: Combat): boolean {
    let best: Item | null = null, bestD = 60;
    for (const it of this.items) {
      if (it.z - it.gh > 30 || Math.abs(f.z - it.gh) > 40) continue;
      const d = floorDist(f.x, f.y, it.x, it.y);
      if (d < bestD) { best = it; bestD = d; }
    }
    if (!best) return false;
    this.items.splice(this.items.indexOf(best), 1);
    best.img.destroy(); best.shadow.destroy(); best.glow.destroy();
    if (f.weapon && f.ammo > 0) this.drop(f.weapon, f.x - f.facing * 30, f.y, 40);
    c.setWeapon(f, best.w);
    c.sfx('pickup', f.x);
    c.popText(f.x, f.y - 150, WEAPONS[best.w].name, '#ffd166');
    return true;
  }

  /* ------------------------------------------------------------ utilisation */

  /** Appui sur « Coup » avec une arme en main. */
  trigger(f: Fighter, c: Combat, aim: { x: number; y: number }): void {
    if (!f.weapon || f.weaponCd > 0) return;
    switch (f.weapon) {
      case 'batte': this.melee(f, c, 15, 620, 74, 'heavy', 'ボコッ'); f.weaponCd = 0.45; break;
      case 'poele': this.melee(f, c, 11, 470, 66, 'bonk', 'ゴーン'); f.weaponCd = 0.4; break;
      case 'fusil': this.shotgun(f, c); f.weaponCd = 0.7; break;
      case 'grenade': this.throwGrenade(f, c, aim); f.weaponCd = 0.4; break;
      case 'harpon': this.fireSpear(f, c); f.weaponCd = 0.8; break;
      case 'tronco': return; // se gère en continu dans chainsaw()
    }
    f.punchT = 0.22;
    this.spend(f, c, 1);
  }

  private spend(f: Fighter, c: Combat, n: number): void {
    const ammo = f.ammo - n;
    if (ammo <= 0) {
      if (f.weapon !== 'grenade') { c.sfx('break', f.x); c.popText(f.x, f.y - 150, 'Cassé !', '#c9d2ee'); }
      c.setWeapon(f, null);
    } else c.setWeapon(f, f.weapon, ammo);
  }

  private melee(f: Fighter, c: Combat, dmg: number, base: number, reach: number, sfx: 'heavy' | 'bonk', fx: string): void {
    const hx = f.x + f.facing * 50, hy = f.y;
    let any = false;
    for (const o of c.fighters) {
      if (o === f || o.state !== 'alive' || o.heldBy) continue;
      if (floorDist(hx, hy, o.x, o.y) < reach && Math.abs(o.z - f.z) < 60) {
        const was = o.stun;
        c.hit(o, f, f.facing, Phaser.Math.Clamp((o.y - f.y) / 60, -0.6, 0.6), dmg, base);
        if (f.weapon === 'poele') {
          // sonné une bonne seconde, mais pas en boucle : la suivante étourdit deux fois moins
          o.stun = Math.max(o.stun, was > 0 ? 0.45 : 1.0); c.popText(o.x, o.y - 175, '★ ★ ★', '#ffd166'); }
        else { c.gore.burst(o.x, o.y - 70 - o.z, 18); c.gore.splat(o.x, o.y, 12); }
        any = true;
      }
    }
    c.sfx(any ? sfx : 'whoosh', f.x, any ? 1 : 0.6);
    if (any) { c.shake(0.007, 120); c.popText(hx, f.y - 120, fx, '#ffd166'); }
  }

  private shotgun(f: Fighter, c: Combat): void {
    const mx = f.x + f.facing * 60, my = f.y, mz = f.z + 45;
    c.sfx('shotgun', f.x);
    c.shake(0.012, 180);
    // éclair et plombs
    const g = this.scene.add.graphics().setDepth(DEPTH.overlay - 2);
    g.fillStyle(0xfff2a8, 0.95).fillCircle(mx, my - mz, 18);
    g.fillStyle(0xff8c42, 0.8).fillTriangle(mx, my - mz - 14, mx + f.facing * 46, my - mz, mx, my - mz + 14);
    g.lineStyle(2, 0xffe08a, 0.9);
    for (let i = 0; i < 7; i++) {
      const a = (Math.random() - 0.5) * 0.6;
      g.lineBetween(mx, my - mz, mx + Math.cos(a) * f.facing * 260, my - mz + Math.sin(a) * 160);
    }
    this.scene.tweens.add({ targets: g, alpha: 0, duration: 120, onComplete: () => g.destroy() });
    f.kvx = -f.facing * 520; // recul
    c.flash(f.x + f.facing * 60, f.y - f.z - 50, 240, 0.15);
    for (const o of c.fighters) {
      if (o === f || o.state !== 'alive' || o.heldBy) continue;
      const dx = (o.x - f.x) * f.facing, dy = (o.y - f.y) / 0.62;
      if (dx < 0 || dx > 300 || Math.abs(dy) > 30 + dx * 0.55 || Math.abs(o.z - f.z) > 80) continue;
      const d = Math.hypot(dx, dy);
      if (d < 95 && o.dmg >= 60) {
        c.kill(o, { cause: 'fusil', killer: f.pid, dirX: f.facing, dirY: 0 });
        continue;
      }
      const k = 1 - d / 340;
      c.hit(o, f, f.facing, dy / Math.max(d, 1) * 0.5, Math.round(22 * k + 6), 1100 * k);
      c.gore.burst(o.x, o.y - 70 - o.z, 26);
      c.gore.splat(o.x + f.facing * 30, o.y, 18);
    }
  }

  private throwGrenade(f: Fighter, c: Combat, aim: { x: number; y: number }): void {
    const len = Math.hypot(aim.x, aim.y);
    const dx = len > 0.3 ? aim.x / len : f.facing, dy = len > 0.3 ? aim.y / len : 0;
    const img = this.scene.add.image(f.x, f.y, 'w-grenade').setScale(0.9);
    const shadow = this.scene.add.ellipse(f.x, f.y, 22, 7, 0x000000, 0.3).setDepth(DEPTH.decals + 0.6);
    this.grenades.push({ x: f.x + dx * 20, y: f.y + dy * 8, z: f.z + 70, vx: dx * 430, vy: dy * 300, vz: 380, fuse: 1.7, owner: f, img, shadow, falling: false });
    c.sfx('throw', f.x);
  }

  private fireSpear(f: Fighter, c: Combat): void {
    const img = this.scene.add.image(f.x, f.y, 'w-spear').setFlipX(f.facing < 0);
    const rope = this.scene.add.graphics();
    this.spears.push({ x: f.x + f.facing * 50, y: f.y, z: f.z + 50, dir: f.facing, dy: 0, dist: 0, owner: f, img, rope, done: 0 });
    c.sfx('harpoon', f.x);
  }

  /** La tronçonneuse tourne tant que « Coup » est maintenu. */
  chainsaw(f: Fighter, c: Combat, dt: number, held: boolean): void {
    f.revving = held && f.weapon === 'tronco' && f.stun <= 0 && !f.holding;
    if (!f.revving) return;
    f.punchT = 0.1;
    // chaque tronçonneuse a son propre rythme
    const tick = (this.sawTick.get(f.pid) ?? 0) - dt;
    this.sawTick.set(f.pid, tick);
    const hx = f.x + f.facing * 52;
    if (tick <= 0) {
      this.sawTick.set(f.pid, 0.1);
      for (const o of c.fighters) {
        if (o === f || o.state !== 'alive' || o.heldBy) continue;
        if (floorDist(hx, f.y, o.x, o.y) < 58 && Math.abs(o.z - f.z) < 50) {
          if (o.dmg >= 115) { c.kill(o, { cause: 'tronconneuse', killer: f.pid, dirX: f.facing }); continue; }
          // la lame accroche : la victime reste collée au lieu d'être repoussée
          // mais elle se décroche au bout d'une seconde : pas de mort garantie au premier contact
          const g = (this.grind.get(o.pid) ?? 0) + 0.1;
          if (g > 1) { this.grind.set(o.pid, 0); c.hit(o, f, f.facing, 0, 6, 620); continue; }
          this.grind.set(o.pid, g);
          c.hit(o, f, f.facing, 0, 5, 0);
          o.kvx = o.kvy = 0; o.vz = 0;
          o.x += (hx + f.facing * 8 - o.x) * 0.3;
          o.y += (f.y - o.y) * 0.3;
          o.stun = Math.max(o.stun, 0.25);
          c.gore.burst(o.x - f.facing * 6, o.y - 60 - o.z, 10);
          if (Math.random() < 0.5) c.gore.splat(o.x, o.y, 10);
        }
      }
    }
    const ammo = f.ammo - dt;
    if (ammo <= 0) { c.sfx('break', f.x); c.setWeapon(f, null); f.revving = false; }
    else c.setWeapon(f, 'tronco', ammo);
  }

  /* ------------------------------------------------------------ simulation */

  update(dt: number, c: Combat, fighting: boolean, clock: number, sudden: boolean): void {
    if (fighting) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        // la carte est grande : plus on est nombreux, plus il tombe d'armes
        const n = [...c.fighters].filter((f) => f.state === 'alive').length;
        this.spawnT = (sudden ? 3.5 + Math.random() * 2 : 7 + Math.random() * 3) * (n > 4 ? 0.65 : 1);
        if (this.items.length < 3 + Math.floor(n / 3)) { const p = this.freeSpot(); this.drop(this.randomWeapon(), p.x, p.y); }
      }
    }

    for (const it of this.items) {
      if (it.z > it.gh || it.vz !== 0) {
        it.vz -= 1700 * dt;
        it.z = Math.max(it.gh, it.z + it.vz * dt);
        if (it.z === it.gh) { if (it.vz < -300) { it.vz = -it.vz * 0.3; c.sfx('drop', it.x, 0.5); } else it.vz = 0; }
      }
      it.t += dt;
      const landed = it.z === it.gh;
      const bob = landed ? Math.sin(it.t * 3) * 4 + 6 : 0;
      it.img.setPosition(it.x, it.y - it.z - bob - 10).setDepth(DEPTH.actors + it.y);
      it.shadow.setScale(1 - Math.min(it.z - it.gh, 400) / 500);
      it.glow.setVisible(landed).setAlpha(0.5 + Math.sin(it.t * 5) * 0.3);
    }

    // grenades
    for (const g of this.grenades) {
      g.fuse -= dt;
      g.vz -= 1500 * dt;
      g.z += g.vz * dt;
      g.x += g.vx * dt; g.y += g.vy * dt;
      const gh = isFloor(g.x, g.y) ? groundAt(g.x, g.y).h : -Infinity;
      if (!g.falling && g.z <= Math.max(gh, 0)) {
        if (gh > -Infinity) {
          g.z = gh;
          if (g.vz < -150) { g.vz = -g.vz * 0.4; c.sfx('tick', g.x); } else g.vz = 0;
          g.vx *= 0.6; g.vy *= 0.6;
        } else g.falling = true;
      }
      const blink = g.fuse < 0.6 ? Math.sin(clock * 50) > 0 : Math.sin(clock * 14) > 0;
      g.img.setPosition(g.x, g.y - g.z - 12).setRotation(g.img.rotation + dt * 9).setDepth(g.falling && isFloor(g.x, g.y + 60) ? DEPTH.behind : DEPTH.actors + g.y)
        .setTint(blink ? 0xff5a36 : 0xffffff);
      g.shadow.setPosition(g.x, g.y - Math.max(gh, 0)).setVisible(!g.falling).setScale(1 - Math.min(g.z - Math.max(gh, 0), 200) / 300);
      if (g.fuse <= 0) this.explode(g, c);
    }
    this.grenades = this.grenades.filter((g) => g.fuse > 0);

    // harpons
    for (const s of this.spears) {
      if (s.done > 0) {
        s.done -= dt;
        s.rope.clear().lineStyle(2, 0xfff6e8, s.done * 3).lineBetween(s.owner.x + s.dir * 40, s.owner.y - s.owner.z - 45, s.x, s.y - s.z);
        s.img.setAlpha(s.done * 3);
        continue;
      }
      const step = 950 * dt;
      s.x += s.dir * step; s.dist += step;
      s.img.setPosition(s.x, s.y - s.z).setDepth(DEPTH.actors + s.y + 1);
      s.rope.clear().lineStyle(2, 0xfff6e8, 0.9).lineBetween(s.owner.x + s.dir * 40, s.owner.y - s.owner.z - 45, s.x, s.y - s.z).setDepth(DEPTH.actors + s.y);
      for (const o of c.fighters) {
        if (o === s.owner || o.state !== 'alive' || o.heldBy) continue;
        if (Math.abs(o.x - s.x) < 34 && Math.abs(o.y - s.y) < 26 && o.z < 90) {
          // on ramène la prise vers le tireur
          const d = Math.abs(o.x - s.owner.x);
          c.hit(o, s.owner, -s.dir, (s.owner.y - o.y) / Math.max(d, 1), 10, 0);
          o.kvx = -s.dir * Math.min(1300, d * 6.5);
          o.kvy = (s.owner.y - o.y) * 4;
          o.stun = Math.max(o.stun, 0.55);
          c.gore.burst(o.x, o.y - 70, 14);
          c.popText(o.x, o.y - 150, 'グサッ', '#ff2a3c');
          s.done = 0.35;
          break;
        }
      }
      if (s.done === 0 && s.dist > 560) s.done = 0.3;
    }
    for (const s of this.spears) if (s.done < 0) { s.img.destroy(); s.rope.destroy(); }
    this.spears = this.spears.filter((s) => s.done >= 0);

    // bruit de tronçonneuse : un seul pour tout le monde
    let rev: Fighter | null = null, idle: Fighter | null = null;
    for (const f of c.fighters) {
      if (f.state !== 'alive' || f.weapon !== 'tronco') continue;
      if (f.revving) rev = f; else idle = f;
    }
    const src = rev ?? idle;
    audio.loop('chainsaw', rev ? 0.22 : idle ? 0.06 : 0, src ? (src.x / 640 - 1) : 0, rev ? 1 : 0);
  }

  private explode(g: Grenade, c: Combat): void {
    c.flash(g.x, g.y - g.z - 40, 420, 0.7);
    g.img.destroy(); g.shadow.destroy();
    if (g.falling) { c.sfx('explosion', g.x, 0.35); return; }
    const { x, y } = g;
    const sy = y - Math.max(g.z, 0); // à l'écran, à la hauteur du sol
    c.sfx('explosion', x);
    c.shake(0.03, 450);
    const fire = this.scene.add.circle(x, sy - 30, 30, 0xffd166, 1).setDepth(DEPTH.overlay - 3);
    const ring = this.scene.add.ellipse(x, sy, 60, 24).setStrokeStyle(6, 0xff8c42, 1).setDepth(DEPTH.decals + 0.8);
    this.scene.tweens.add({ targets: fire, scale: 3.4, alpha: 0, duration: 320, ease: 'Cubic.easeOut', onComplete: () => fire.destroy() });
    this.scene.tweens.add({ targets: ring, scale: 4.2, alpha: 0, duration: 420, onComplete: () => ring.destroy() });
    for (let i = 0; i < 6; i++) {
      const smoke = this.scene.add.circle(x + (Math.random() - 0.5) * 80, sy - 20 - Math.random() * 40, 16 + Math.random() * 14, 0x3a3f55, 0.7).setDepth(DEPTH.overlay - 4);
      this.scene.tweens.add({ targets: smoke, y: smoke.y - 90, scale: 2.2, alpha: 0, duration: 900 + Math.random() * 500, onComplete: () => smoke.destroy() });
    }
    c.popText(x, sy - 120, 'ドカーン', '#ff8c42');
    for (const o of c.fighters) {
      if (o.state !== 'alive') continue;
      const d = floorDist(x, y, o.x, o.y);
      if (d < 62 && Math.abs(o.z - g.z) < 80) { c.kill(o, { cause: 'grenade', killer: g.owner.pid, dirX: Math.sign(o.x - x) || 1 }); continue; }
      if (d < 150) {
        const k = 1 - d / 170;
        if (o.heldBy) continue;
        c.hit(o, g.owner, o.x - x || 1, (o.y - y) / 0.62, Math.round(30 * k), 1000 * k);
        c.gore.burst(o.x, o.y - 60, 12);
      }
    }
  }

  /** Fin de manche ou redémarrage. */
  clear(): void {
    for (const it of this.items) { it.img.destroy(); it.shadow.destroy(); it.glow.destroy(); }
    for (const g of this.grenades) { g.img.destroy(); g.shadow.destroy(); }
    for (const s of this.spears) { s.img.destroy(); s.rope.destroy(); }
    this.items = []; this.grenades = []; this.spears = [];
    audio.loop('chainsaw', 0);
  }
}
