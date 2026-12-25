// Première version jouable de « La Fosse » : l'estrade, les déplacements, le saut, la ruée et le coup.
// Pas encore de dégâts, de pièges ni de morts : ça arrive au jour 3.
import Phaser from 'phaser';
import type { HostNet, HostPlayer } from '../../shared/net/host';
import { BTN, PLAYER_COLORS } from '../../shared/protocol';
import { CHAR_VIEWBOX, type Pose, characterDataUrl } from '../../shared/art/character';

export const WORLD_W = 1280;
export const WORLD_H = 720;

// Estrade vue légèrement de dessus : un trapèze.
const TL = { x: 250, y: 250 }, TR = { x: 1030, y: 250 }, BR = { x: 1150, y: 620 }, BL = { x: 130, y: 620 };
const FLOOR_MIN_Y = TL.y + 18, FLOOR_MAX_Y = BL.y - 8;
const SPRITE_SCALE = 0.62;
const SPEED = 300;           // px/s
const DASH_SPEED = 950;
const DASH_COOLDOWN = 0.7;   // s
const JUMP_SPEED = 560;
const GRAVITY = 1700;
const POSES: Pose[] = ['idle', 'punch', 'dash', 'jump'];

interface Fighter {
  pid: string;
  key: string; // texture de base (couleur + accessoire)
  x: number; y: number; z: number; vz: number;
  dvx: number; dvy: number; // élan de la ruée
  facing: 1 | -1;
  prevB: number;
  dashCd: number; punchT: number; walkT: number;
  root: Phaser.GameObjects.Container;
  shadow: Phaser.GameObjects.Ellipse;
  sprite: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
}

function edges(y: number): [number, number] {
  const v = (y - TL.y) / (BL.y - TL.y);
  return [TL.x + (BL.x - TL.x) * v, TR.x + (BR.x - TR.x) * v];
}

export class FosseScene extends Phaser.Scene {
  private fighters = new Map<string, Fighter>();
  private pending = new Set<string>();

  constructor(private net: HostNet) { super('fosse'); }

  create(): void {
    this.drawStage();
    this.add.text(WORLD_W / 2, 26, 'La Fosse · prototype', { fontFamily: "'Reggae One', sans-serif", fontSize: '22px', color: '#ffd9b0' })
      .setOrigin(0.5, 0).setStroke('#141a3a', 6).setDepth(10_000);
  }

  private drawStage(): void {
    const g = this.add.graphics();
    // face avant (épaisseur de l'estrade)
    g.fillStyle(0x6b3a1c).fillPoints([BL, BR, { x: BR.x, y: BR.y + 56 }, { x: BL.x, y: BL.y + 56 }], true);
    g.fillStyle(0x4a2610);
    for (let i = 0; i <= 6; i++) {
      const x = BL.x + ((BR.x - BL.x) * i) / 6;
      g.fillRect(x - 10, BL.y + 56, 20, 60);
    }
    // plateau
    g.fillStyle(0xc98b4f).fillPoints([TL, TR, BR, BL], true);
    g.lineStyle(2, 0x8a5528, 0.9);
    for (let j = 1; j < 9; j++) {
      const y = TL.y + ((BL.y - TL.y) * j) / 9;
      const [l, r] = edges(y);
      g.lineBetween(l, y, r, y);
    }
    g.lineStyle(4, 0x3a1e0c).strokePoints([TL, TR, BR, BL], true);
    g.setDepth(0);
  }

  private textureKey(p: HostPlayer, pose: Pose): string { return `c${p.color}-${p.acc}-${pose}`; }

  /** Crée les textures d'un joueur (4 poses) à partir du SVG du personnage, puis son combattant. */
  private ensureFighter(p: HostPlayer): void {
    const existing = this.fighters.get(p.pid);
    const base = `c${p.color}-${p.acc}`;
    if (existing && existing.key === base) return;
    if (this.pending.has(p.pid)) return;
    const missing = POSES.filter((pose) => !this.textures.exists(this.textureKey(p, pose)));
    if (missing.length) {
      this.pending.add(p.pid);
      let left = missing.length;
      const onAdd = (key: string) => {
        if (!missing.some((pose) => this.textureKey(p, pose) === key)) return;
        if (--left === 0) {
          this.textures.off(Phaser.Textures.Events.ADD, onAdd);
          this.pending.delete(p.pid);
          this.spawn(p, existing);
        }
      };
      this.textures.on(Phaser.Textures.Events.ADD, onAdd);
      for (const pose of missing) this.textures.addBase64(this.textureKey(p, pose), characterDataUrl({ color: p.color, acc: p.acc, pose, width: 200 }));
      return;
    }
    this.spawn(p, existing);
  }

  private spawn(p: HostPlayer, previous?: Fighter): void {
    previous?.root.destroy();
    const i = [...this.net.players.keys()].indexOf(p.pid);
    const angle = (i / 8) * Math.PI * 2;
    const x = previous?.x ?? WORLD_W / 2 + Math.cos(angle) * 260;
    const y = previous?.y ?? (FLOOR_MIN_Y + FLOOR_MAX_Y) / 2 + Math.sin(angle) * 120;
    const shadow = this.add.ellipse(0, 0, 70, 18, 0x000000, 0.35);
    const sprite = this.add.image(0, 0, this.textureKey(p, 'idle'))
      .setOrigin(0.5, -CHAR_VIEWBOX.y / CHAR_VIEWBOX.h).setScale(SPRITE_SCALE);
    const label = this.add.text(0, -112, p.name, { fontFamily: "'Zen Maru Gothic', sans-serif", fontSize: '20px', fontStyle: 'bold', color: PLAYER_COLORS[p.color] })
      .setOrigin(0.5, 1).setStroke('#141a3a', 6);
    const root = this.add.container(x, y, [shadow, sprite, label]);
    this.fighters.set(p.pid, {
      pid: p.pid, key: `c${p.color}-${p.acc}`, x, y, z: 0, vz: 0, dvx: 0, dvy: 0, facing: 1, prevB: 0,
      dashCd: 0, punchT: 0, walkT: 0, root, shadow, sprite, label,
    });
  }

  update(_time: number, deltaMs: number): void {
    // joueurs arrivés / partis
    for (const p of this.net.players.values()) this.ensureFighter(p);
    for (const [pid, f] of this.fighters) if (!this.net.players.has(pid)) { f.root.destroy(); this.fighters.delete(pid); }

    if (this.net.phase !== 'playing') return;
    const dt = Math.min(deltaMs / 1000, 1 / 20);

    for (const f of this.fighters.values()) {
      const p = this.net.players.get(f.pid)!;
      const { x: jx, y: jy, b } = p.connected ? p.input : { x: 0, y: 0, b: 0 };
      const pressed = b & ~f.prevB;
      f.prevB = b;

      // déplacement (le joystick est déjà limité à un cercle de rayon 1)
      let vx = jx * SPEED, vy = jy * SPEED * 0.8;
      if (Math.abs(jx) > 0.15) f.facing = jx > 0 ? 1 : -1;

      f.dashCd = Math.max(0, f.dashCd - dt);
      if (pressed & BTN.dash && f.dashCd === 0) {
        const len = Math.hypot(jx, jy);
        const dx = len > 0.2 ? jx / len : f.facing, dy = len > 0.2 ? jy / len : 0;
        f.dvx = dx * DASH_SPEED; f.dvy = dy * DASH_SPEED * 0.8;
        f.dashCd = DASH_COOLDOWN;
      }
      if (pressed & BTN.jump && f.z === 0) f.vz = JUMP_SPEED;
      if (pressed & BTN.punch) f.punchT = 0.22;

      vx += f.dvx; vy += f.dvy;
      const decay = Math.pow(0.0008, dt);
      f.dvx *= decay; f.dvy *= decay;

      f.x += vx * dt; f.y += vy * dt;
      f.y = Phaser.Math.Clamp(f.y, FLOOR_MIN_Y, FLOOR_MAX_Y);
      const [l, r] = edges(f.y);
      f.x = Phaser.Math.Clamp(f.x, l + 30, r - 30); // jour 3 : on pourra tomber dans le vide

      if (f.z > 0 || f.vz > 0) { f.vz -= GRAVITY * dt; f.z = Math.max(0, f.z + f.vz * dt); if (f.z === 0) f.vz = 0; }
      f.punchT = Math.max(0, f.punchT - dt);

      // rendu
      const moving = Math.hypot(vx, vy) > 40;
      f.walkT += moving ? dt * 14 : 0;
      const pose: Pose = f.punchT > 0 ? 'punch' : f.z > 0 ? 'jump' : Math.hypot(f.dvx, f.dvy) > 250 ? 'dash' : 'idle';
      const tex = this.textureKey(p, pose);
      if (f.sprite.texture.key !== tex && this.textures.exists(tex)) f.sprite.setTexture(tex);
      const bob = moving && f.z === 0 ? Math.abs(Math.sin(f.walkT)) * 6 : 0;
      f.sprite.setY(-f.z - bob).setFlipX(f.facing < 0);
      f.label.setY(-112 - f.z - bob);
      const s = 1 - Math.min(f.z, 200) / 400;
      f.shadow.setScale(s);
      f.root.setPosition(f.x, f.y).setDepth(f.y).setAlpha(p.connected ? 1 : 0.4);
    }
  }
}
