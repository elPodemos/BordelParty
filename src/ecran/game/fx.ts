// Effets de jeu : poussière (pas, ruée, atterrissage), impacts des coups, traînées de vitesse, onde de choc.
import Phaser from 'phaser';
import { DEPTH } from './geometry';

function makeTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists('puff')) {
    const c = scene.textures.createCanvas('puff', 64, 64)!;
    const ctx = c.getContext();
    const grd = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.6, 'rgba(255,255,255,0.6)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, 64, 64);
    c.refresh();
  }
  if (!scene.textures.exists('spark')) {
    const g = scene.make.graphics({}, false);
    g.fillStyle(0xffffff).fillRoundedRect(0, 0, 24, 6, 3);
    g.generateTexture('spark', 24, 6);
    g.destroy();
  }
}

export class Fx {
  private dustE: Phaser.GameObjects.Particles.ParticleEmitter;

  constructor(private scene: Phaser.Scene) {
    makeTextures(scene);
    this.dustE = scene.add.particles(0, 0, 'puff', {
      speed: { min: 20, max: 110 }, angle: { min: 180, max: 360 }, gravityY: -30,
      lifespan: { min: 380, max: 700 }, scale: { start: 0.45, end: 1.1 }, alpha: { start: 0.55, end: 0 },
      tint: [0xd8cbb0, 0xbfb29a, 0xe8dcc4], emitting: false,
    }).setDepth(DEPTH.actors + 3000);
  }

  /** Nuage de poussière au sol (x, y écran, déjà décalé de la hauteur du sol). */
  dust(x: number, y: number, n: number, depthY: number): void {
    this.dustE.setDepth(DEPTH.actors + depthY + 1);
    this.dustE.explode(n, x, y);
  }

  /** Impact d'un coup : étoile blanche, étincelles, anneau. power 0..1. */
  impact(x: number, y: number, power: number, color = 0xffd166): void {
    const s = this.scene;
    const g = s.add.graphics().setDepth(DEPTH.overlay - 2).setPosition(x, y);
    const pts: Phaser.Math.Vector2[] = [];
    const n = 10, r0 = 12 + power * 8, r1 = 30 + power * 34;
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * Math.PI * 2 + Math.random() * 0.15, r = i % 2 ? r0 : r1 * (0.7 + Math.random() * 0.5);
      pts.push(new Phaser.Math.Vector2(Math.cos(a) * r, Math.sin(a) * r));
    }
    g.fillStyle(color).fillPoints(pts, true);
    g.fillStyle(0xffffff).fillCircle(0, 0, r0 * 0.9);
    g.lineStyle(3, 0x141a3a).strokePoints(pts, true);
    g.setScale(0.4).setAngle(Math.random() * 360);
    s.tweens.add({ targets: g, scale: 1, duration: 70, ease: 'Back.easeOut' });
    s.tweens.add({ targets: g, alpha: 0, scale: 1.25, delay: 90, duration: 140, onComplete: () => g.destroy() });
    const ring = s.add.circle(x, y, 18).setStrokeStyle(4 + power * 3, 0xffffff, 0.9).setDepth(DEPTH.overlay - 3);
    s.tweens.add({ targets: ring, scale: 2.4 + power * 2, alpha: 0, duration: 260, onComplete: () => ring.destroy() });
    // étincelles orientées dans leur sens de vol
    const n2 = Math.round(6 + power * 8);
    for (let i = 0; i < n2; i++) {
      const a = Math.random() * Math.PI * 2, d = 50 + Math.random() * (60 + power * 80);
      const sp = s.add.image(x, y, 'spark').setRotation(a).setTint(i % 3 ? 0xffd166 : 0xffffff)
        .setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.overlay - 3);
      s.tweens.add({ targets: sp, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * 0.8, scaleX: 0.2, alpha: 0, duration: 160 + Math.random() * 140, ease: 'Quad.easeOut', onComplete: () => sp.destroy() });
    }
  }

  /** Traînée de vitesse derrière quelqu'un qui fonce. */
  speedLines(x: number, y: number, vx: number, vy: number, color: number): void {
    const s = this.scene, len = Math.hypot(vx, vy) || 1, ux = vx / len, uy = vy / len;
    for (let i = 0; i < 2; i++) {
      const ox = (Math.random() - 0.5) * 50, oy = (Math.random() - 0.5) * 60 - 50;
      const l = s.add.line(0, 0, x + ox, y + oy, x + ox - ux * (70 + Math.random() * 60), y + oy - uy * (40 + Math.random() * 30), i ? 0xffffff : color, 0.8)
        .setOrigin(0, 0).setLineWidth(i ? 2 : 4).setDepth(DEPTH.actors + y - 1);
      s.tweens.add({ targets: l, alpha: 0, duration: 200, onComplete: () => l.destroy() });
    }
  }

  /** Arc de mouvement « smear » devant un coup, façon anime. */
  smear(x: number, y: number, facing: number, color: number, big = false): void {
    const s = this.scene;
    const g = s.add.graphics().setPosition(x, y).setDepth(DEPTH.overlay - 4);
    const r = big ? 70 : 52, a0 = -1.2, a1 = 1.0;
    const pts: Phaser.Math.Vector2[] = [];
    for (let i = 0; i <= 14; i++) { const a = a0 + (a1 - a0) * (i / 14); pts.push(new Phaser.Math.Vector2(Math.cos(a) * r * facing, Math.sin(a) * r * 0.8)); }
    for (let i = 14; i >= 0; i--) {
      const a = a0 + (a1 - a0) * (i / 14), k = Math.sin((i / 14) * Math.PI);
      pts.push(new Phaser.Math.Vector2(Math.cos(a) * (r - 6 - k * (big ? 26 : 18)) * facing, Math.sin(a) * (r - 6 - k * (big ? 26 : 18)) * 0.8));
    }
    g.fillStyle(0xffffff, 0.95).fillPoints(pts, true);
    g.lineStyle(3, color, 0.9).strokePoints(pts, true);
    g.setScale(0.7);
    s.tweens.add({ targets: g, scale: 1.1, alpha: 0, duration: 150, ease: 'Quad.easeOut', onComplete: () => g.destroy() });
  }

  /** Onde de choc au sol (grosse chute, explosion). */
  shock(x: number, y: number, size: number): void {
    const e = this.scene.add.ellipse(x, y, 40, 16).setStrokeStyle(4, 0xfff6e8, 0.8).setDepth(DEPTH.decals + 1);
    this.scene.tweens.add({ targets: e, scale: size / 20, alpha: 0, duration: 380, ease: 'Quad.easeOut', onComplete: () => e.destroy() });
  }
}
