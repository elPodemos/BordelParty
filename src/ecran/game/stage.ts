// Le décor du Sanctuaire : sol, faces, falaises, eau, lumières et accessoires. Tout est dessiné en code.
import Phaser from 'phaser';
import { CENTER, DEPTH, REGIONS, type Region, WORLD_H, WORLD_W, groundAt, regionById } from './geometry';
import type { Fighter } from './fighter';
import { type LightSource, quality } from './lighting';

const INK = 0x1a0e06;
const VERMILION = 0xc8102e;

/** Petit générateur pseudo-aléatoire : le décor est le même à chaque partie. */
function rng(seed: number): () => number {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s % 100000) / 100000; };
}

function makeTextures(scene: Phaser.Scene): void {
  const tex = (key: string, w: number, h: number, draw: (g: Phaser.GameObjects.Graphics) => void) => {
    if (scene.textures.exists(key)) return;
    const g = scene.make.graphics({}, false);
    draw(g); g.generateTexture(key, w, h); g.destroy();
  };
  tex('water', 128, 128, (g) => {
    g.fillStyle(0x183a5e).fillRect(0, 0, 128, 128);
    const r = rng(7);
    for (let i = 0; i < 26; i++) {
      const x = r() * 128, y = r() * 128, w = 10 + r() * 30;
      g.fillStyle(i % 3 ? 0x2a5a86 : 0x7fb8e0, i % 3 ? 0.6 : 0.45).fillRoundedRect(x, y, w, 3, 1.5);
      if (x + w > 128) g.fillRoundedRect(x - 128, y, w, 3, 1.5);
    }
  });
  tex('onsen-water', 128, 128, (g) => {
    g.fillStyle(0x3f9ea3).fillRect(0, 0, 128, 128);
    const r = rng(11);
    for (let i = 0; i < 18; i++) g.fillStyle(0xbff2ee, 0.35).fillCircle(r() * 128, r() * 128, 3 + r() * 6);
  });
  tex('ember', 8, 8, (g) => { g.fillStyle(0xffffff).fillCircle(4, 4, 4); });
  tex('glow', 128, 128, (g) => {
    for (let i = 12; i > 0; i--) g.fillStyle(0xffffff, 0.06).fillCircle(64, 64, i * 5.3);
  });
  tex('steam', 32, 32, (g) => { for (let i = 6; i > 0; i--) g.fillStyle(0xffffff, 0.12).fillCircle(16, 16, i * 2.6); });
}

interface Occluder { obj: Phaser.GameObjects.Graphics; x0: number; x1: number; top: number; y: number }
interface Light { img: Phaser.GameObjects.Image; base: number; phase: number }

export class Stage {
  private water: Phaser.GameObjects.TileSprite[] = [];
  private lights: Light[] = [];
  private occluders: Occluder[] = [];
  private bridges = new Map<string, Phaser.GameObjects.Graphics>();
  private neons: { t: Phaser.GameObjects.Text; back: Phaser.GameObjects.Image; phase: number }[] = [];
  /** Lumières fixes, pour la nuit (voir Lighting). */
  readonly lightSources: LightSource[] = [];

  constructor(private scene: Phaser.Scene) {
    makeTextures(scene);
    this.abyss();
    this.waters();
    const ground = scene.add.graphics().setDepth(DEPTH.stage);
    const cliffs = scene.add.graphics().setDepth(DEPTH.cliff);
    for (const r of REGIONS) {
      if (r.kind === 'water' || r.kind === 'onsen') continue;
      if (r.kind === 'bridge') { this.bridge(r); continue; }
      if (r.flat) this.top(ground, r);
      this.cliff(cliffs, r);
    }
    this.blocks();
    this.props();
  }

  /* ------------------------------------------------------------ le gouffre */

  private abyss(): void {
    const s = this.scene;
    const g = s.add.graphics().setDepth(DEPTH.abyss);
    g.fillStyle(0x07050d).fillRect(-400, -400, WORLD_W + 800, WORLD_H + 800);
    const r = rng(3);
    for (let i = 0; i < 40; i++) {
      const x = r() * WORLD_W, y = r() * WORLD_H, rad = 120 + r() * 260;
      g.fillStyle(i % 3 ? 0x3a0612 : 0x5a1408, 0.08 + r() * 0.08).fillCircle(x, y, rad);
    }
    // braises qui remontent du fond
    s.add.particles(0, 0, 'ember', {
      x: { min: -200, max: WORLD_W + 200 }, y: { min: 0, max: WORLD_H + 200 },
      speedY: { min: -40, max: -14 }, speedX: { min: -8, max: 8 },
      lifespan: { min: 3000, max: 6000 }, scale: { start: 0.7, end: 0.1 },
      alpha: { start: 0.8, end: 0 }, tint: [0xff5a36, 0xffb347, 0xc8102e],
      frequency: 60, blendMode: Phaser.BlendModes.ADD,
    }).setDepth(DEPTH.abyss + 1);
  }

  private waters(): void {
    for (const id of ['river', 'pool']) {
      const r = regionById(id);
      const t = this.scene.add.tileSprite((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2 - r.h, r.x1 - r.x0, r.y1 - r.y0, id === 'river' ? 'water' : 'onsen-water')
        .setDepth(id === 'pool' ? DEPTH.stage + 0.3 : DEPTH.stage - 1); // le bassin est creusé dans le dallage
      this.water.push(t);
      const g = this.scene.add.graphics().setDepth(id === 'pool' ? DEPTH.stage + 0.35 : DEPTH.stage - 0.9);
      // berges sombres et écume
      g.fillStyle(0x000000, 0.35).fillRect(r.x0, r.y0 - r.h, 10, r.y1 - r.y0).fillRect(r.x1 - 10, r.y0 - r.h, 10, r.y1 - r.y0);
      g.fillStyle(0xffffff, 0.25).fillRect(r.x0 + 10, r.y0 - r.h, 3, r.y1 - r.y0).fillRect(r.x1 - 13, r.y0 - r.h, 3, r.y1 - r.y0);
      if (id === 'pool') {
        g.lineStyle(6, 0x4d4a55).strokeRoundedRect(r.x0 - 4, r.y0 + 26, r.x1 - r.x0 + 8, r.y1 - r.y0 + 8, 18);
        this.scene.add.particles(0, 0, 'steam', {
          x: { min: r.x0 + 20, max: r.x1 - 20 }, y: { min: r.y0 + 40, max: r.y1 + 20 },
          speedY: { min: -40, max: -20 }, lifespan: 2600, scale: { start: 1, end: 3.5 }, alpha: { start: 0.35, end: 0 },
          frequency: 140,
        }).setDepth(DEPTH.overlay - 50);
      }
    }
  }

  /* ------------------------------------------------------------ sols */

  private top(g: Phaser.GameObjects.Graphics, r: Region): void {
    const { x0, x1 } = r;
    const y0 = r.y0 - r.h, y1 = r.y1 - (r.h1 ?? r.h);
    const w = x1 - x0, h = y1 - y0;
    const rnd = rng(r.x0 * 7 + r.y0);
    switch (r.kind) {
      case 'stone': {
        g.fillStyle(0x6b6577).fillRect(x0, y0, w, h);
        const tw = 92, th = 54;
        for (let row = 0, y = y0; y < y1; row++, y += th) {
          for (let x = x0 - (row % 2) * tw / 2; x < x1; x += tw) {
            const cx = Math.max(x, x0), cw = Math.min(x + tw, x1) - cx, ch = Math.min(th, y1 - y);
            const shade = [0x726c80, 0x655f72, 0x7a7488, 0x5e586b][Math.floor(rnd() * 4)];
            g.fillStyle(shade).fillRect(cx + 2, y + 2, cw - 4, ch - 4);
            g.fillStyle(0xffffff, 0.06).fillRect(cx + 2, y + 2, cw - 4, 3);
            if (rnd() < 0.15) g.lineStyle(1.5, 0x48435a, 0.8).lineBetween(cx + cw * rnd(), y + 4, cx + cw * rnd(), y + ch - 4);
          }
        }
        break;
      }
      case 'veranda': {
        g.fillStyle(0x6e3518).fillRect(x0, y0, w, h);
        for (let y = y0; y < y1; y += 20) {
          g.fillStyle(rnd() < 0.5 ? 0x7a3e1e : 0x66311a).fillRect(x0, y + 1, w, 18);
          g.fillStyle(0xffffff, 0.05).fillRect(x0, y + 1, w, 2);
          for (let x = x0 + rnd() * 300; x < x1; x += 260 + rnd() * 200) g.fillStyle(0x4a2210).fillRect(x, y + 1, 2, 18);
        }
        g.fillStyle(0xffd9a0, 0.06).fillRect(x0, y0, w, 60); // reflet des shoji
        break;
      }
      case 'stairs': {
        for (let y = y0, i = 0; y < y1; y += 14, i++) {
          g.fillStyle(i % 2 ? 0x8a4a26 : 0x5e2e14).fillRect(x0, y, w, Math.min(14, y1 - y));
        }
        g.fillStyle(VERMILION).fillRect(x0 - 8, y0, 8, h).fillRect(x1, y0, 8, h);
        break;
      }
      case 'earth': case 'moss': case 'dirt': {
        const base = r.kind === 'earth' ? 0x4f3e2c : r.kind === 'moss' ? 0x34502e : 0x6b4e33;
        const spots = r.kind === 'earth' ? [0x5d4a35, 0x41331f] : r.kind === 'moss' ? [0x426a38, 0x2a4224, 0x5a8040] : [0x7a5a3d, 0x5a402a];
        g.fillStyle(base).fillRect(x0, y0, w, h);
        for (let i = 0; i < w * h / 900; i++) {
          g.fillStyle(spots[Math.floor(rnd() * spots.length)], 0.7).fillEllipse(x0 + rnd() * w, y0 + rnd() * h, 6 + rnd() * 22, 3 + rnd() * 8);
        }
        break;
      }
      case 'sand': {
        // jardin sec : sable ratissé en vagues, quelques rochers
        g.fillStyle(0xcdbf9e).fillRect(x0, y0, w, h);
        g.lineStyle(2, 0xa8997a, 0.7);
        for (let y = y0 + 10; y < y1; y += 13) {
          g.beginPath();
          for (let x = x0; x <= x1; x += 20) {
            const yy = y + Math.sin((x - x0) / 60) * 3;
            if (x === x0) g.moveTo(x, yy); else g.lineTo(x, yy);
          }
          g.strokePath();
        }
        for (const [rx, ry, rr] of [[x0 + w * 0.22, y0 + h * 0.5, 34], [x0 + w * 0.78, y0 + h * 0.45, 26], [x0 + w * 0.55, y0 + h * 0.7, 18]]) {
          g.lineStyle(2, 0xa8997a, 0.8);
          for (let k = 1; k <= 3; k++) g.strokeEllipse(rx, ry, (rr + k * 16) * 2, (rr + k * 16) * 1.1);
          g.fillStyle(0xcdbf9e).fillEllipse(rx, ry, rr * 2 + 10, rr * 1.1 + 6);
          g.fillStyle(0x5e586b).fillEllipse(rx, ry, rr * 2, rr * 1.1);
          g.fillStyle(0xffffff, 0.12).fillEllipse(rx - rr * 0.3, ry - rr * 0.2, rr, rr * 0.4);
        }
        break;
      }
      default:
        g.fillStyle(0x777777).fillRect(x0, y0, w, h);
    }
    g.lineStyle(3, INK, 0.7).strokeRect(x0, y0, w, h);
    if (r.id === 'court') this.emblem(g, CENTER.x, CENTER.y);
  }

  /** Grand mitsudomoe peint au centre de la cour. */
  private emblem(g: Phaser.GameObjects.Graphics, cx: number, cy: number): void {
    const R0 = 170;
    g.fillStyle(0x8a0a1e, 0.55).fillEllipse(cx, cy, R0 * 2, R0 * 2 * 0.62);
    g.lineStyle(6, 0xffb347, 0.6).strokeEllipse(cx, cy, R0 * 2 + 16, (R0 * 2 + 16) * 0.62);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
      const hx = cx + Math.cos(a) * R0 * 0.42, hy = cy + Math.sin(a) * R0 * 0.42 * 0.62;
      g.fillStyle(0xffb347, 0.7).fillEllipse(hx, hy, R0 * 0.62, R0 * 0.62 * 0.62);
      // la queue de la virgule s'enroule autour du centre
      const pts: Phaser.Math.Vector2[] = [];
      for (let k = 0; k <= 12; k++) {
        const t = a + (k / 12) * 2.2, rr = R0 * (0.42 + (k / 12) * 0.38) * (1 - k / 30);
        pts.push(new Phaser.Math.Vector2(cx + Math.cos(t) * rr, cy + Math.sin(t) * rr * 0.62));
      }
      g.lineStyle(R0 * 0.12, 0xffb347, 0.7).strokePoints(pts, false);
    }
  }

  /** Face avant et falaise sous les bords qui donnent sur le vide. */
  private cliff(g: Phaser.GameObjects.Graphics, r: Region): void {
    if (!r.flat || r.h1 !== undefined) return;
    const yTop = r.y1 - r.h;
    for (let x = r.x0; x < r.x1; x += 8) {
      const front = groundAt(x + 4, r.y1 + 8);
      if (front.region?.kind === 'stairs') continue;
      // au sol : falaise seulement au-dessus du vide ; en hauteur : dès que le devant est plus bas
      if (r.h === 0 ? front.h > -Infinity && front.region?.kind !== 'water' : front.h >= r.h - 1) continue;
      const depth = r.h > 0 ? r.h : 150;
      const rnd = rng(Math.floor(x));
      const color = r.kind === 'veranda' ? 0x3a1a0a : r.kind === 'moss' || r.kind === 'earth' ? 0x3a2c1e : 0x3d3646;
      const len = r.h > 0 ? depth : depth * (0.7 + rnd() * 0.5);
      for (let i = 0; i < 6; i++) {
        g.fillStyle(color, 1 - i / 6).fillRect(x, yTop + (len * i) / 6, 8, len / 6 + 1);
      }
      if (r.h === 0) g.fillStyle(0xffffff, 0.12).fillRect(x, yTop, 8, 3);
    }
    if (r.kind === 'veranda') {
      // piliers vermillon et treillis sous la véranda
      const pg = this.scene.add.graphics().setDepth(DEPTH.actors + r.y1);
      for (let x = r.x0 + 20; x < r.x1; x += 140) {
        if (groundAt(x + 10, r.y1 + 8).h > 0) continue; // devant un escalier
        pg.fillStyle(VERMILION).fillRect(x, yTop, 20, r.h);
        pg.fillStyle(0x000000, 0.25).fillRect(x + 14, yTop, 6, r.h);
      }
      pg.fillStyle(0x2a1408).fillRect(r.x0, yTop, r.x1 - r.x0, 10);
      pg.lineStyle(2, 0x000000, 0.5).lineBetween(r.x0, yTop + 10, r.x1, yTop + 10);
    }
  }

  private bridge(r: Region): void {
    const g = this.scene.add.graphics().setDepth(DEPTH.stage + 0.5);
    const w = r.x1 - r.x0, h = r.y1 - r.y0;
    g.fillStyle(0x5a2a12).fillRect(r.x0, r.y0 + 6, w, h); // ombre sur l'eau
    for (let x = r.x0; x < r.x1; x += 14) g.fillStyle((x / 14) % 2 ? 0xb5642e : 0x9a5226).fillRect(x, r.y0, 13, h);
    g.lineStyle(2, INK, 0.8).strokeRect(r.x0, r.y0, w, h);
    // garde-corps rouges (décor : on passe par-dessus quand on est projeté)
    g.fillStyle(VERMILION);
    for (const y of [r.y0 - 4, r.y1 - 4]) {
      g.fillRect(r.x0, y - 22, w, 6);
      for (let x = r.x0; x <= r.x1; x += 45) g.fillRect(x - 3, y - 22, 6, 26);
    }
    g.fillStyle(0xffd166).fillCircle(r.x0, r.y0 - 30, 5).fillCircle(r.x1, r.y0 - 30, 5).fillCircle(r.x0, r.y1 - 30, 5).fillCircle(r.x1, r.y1 - 30, 5);
    this.bridges.set(r.id, g);
  }

  /** Un pont qui casse disparaît du décor (la physique est gérée par Region.off). */
  breakBridge(id: string, broken: boolean): void {
    const g = this.bridges.get(id);
    if (g) g.setVisible(!broken);
  }

  /* ------------------------------------------------------------ volumes : temple, stands, lanternes, torii */

  private blocks(): void {
    const s = this.scene;
    // le temple
    const t = regionById('temple');
    const tg = s.add.graphics().setDepth(DEPTH.actors + t.y1);
    // la façade s'arrête là où commence le plancher de la véranda (qui est surélevé)
    const base = t.y1 - regionById('veranda').h, wallTop = base - 170, top = wallTop - 86;
    tg.fillStyle(0x3a1c0e).fillRect(t.x0, wallTop, t.x1 - t.x0, base - wallTop);
    for (let x = t.x0 + 40; x < t.x1 - 40; x += 120) {
      tg.fillStyle(0xffe2b0, 0.9).fillRect(x, wallTop + 40, 100, base - wallTop - 60);    // shoji éclairés
      tg.lineStyle(2, 0x5a2a12).strokeRect(x, wallTop + 40, 100, base - wallTop - 60);
      for (let k = 1; k < 4; k++) tg.lineBetween(x + k * 25, wallTop + 40, x + k * 25, base - 20);
      for (let k = 1; k < 4; k++) tg.lineBetween(x, wallTop + 40 + k * (base - wallTop - 60) / 4, x + 100, wallTop + 40 + k * (base - wallTop - 60) / 4);
      tg.fillStyle(VERMILION).fillRect(x - 14, wallTop, 12, base - wallTop);
    }
    // grand toit recourbé
    tg.fillStyle(0x23202e).fillPoints([
      new Phaser.Math.Vector2(t.x0 - 120, wallTop + 6), new Phaser.Math.Vector2(t.x0 + 60, top + 10),
      new Phaser.Math.Vector2(t.x1 - 60, top + 10), new Phaser.Math.Vector2(t.x1 + 120, wallTop + 6),
      new Phaser.Math.Vector2(t.x1 + 60, wallTop + 22), new Phaser.Math.Vector2(t.x0 - 60, wallTop + 22),
    ], true);
    tg.lineStyle(3, 0xffb347, 0.7).lineBetween(t.x0 - 110, wallTop + 8, t.x1 + 110, wallTop + 8);
    tg.fillStyle(0xffb347).fillCircle((t.x0 + t.x1) / 2, top + 40, 22);
    tg.fillStyle(0x23202e).fillCircle((t.x0 + t.x1) / 2, top + 40, 12);
    this.light((t.x0 + t.x1) / 2, base - 60, 0xffd9a0, 4.5, 0.25);
    // enseignes au néon
    this.neon((t.x0 + t.x1) / 2, wallTop - 14, '地獄祭', '#ff3b6b', 58);
    this.neon(t.x0 + 150, wallTop - 34, '血', '#ff5a36', 44);
    this.neon(t.x1 - 150, wallTop - 34, '鬼', '#b48cff', 44);
    this.neon(2762, 760, '屋台', '#3be0ff', 36, true);
    this.neon(2762, 1110, '射的', '#ffd166', 36, true);
    this.neon(2150, 1545, '♨湯', '#7fd4ff', 34);

    // les stands
    const colors = [0xc8102e, 0x2a6fdb, 0xffb347, 0x06a77d];
    const names = ['たこ焼き', '金魚', 'りんご飴', '射的'];
    ['stall1', 'stall2', 'stall3', 'stall4'].forEach((id, i) => {
      const r = regionById(id);
      const w = r.x1 - r.x0;
      const topY0 = r.y0 - r.h, topY1 = r.y1 - r.h;
      const roof = s.add.graphics().setDepth(DEPTH.actors + r.y0 - 0.5);
      for (let y = topY0, k = 0; y < topY1; y += 16, k++) roof.fillStyle(k % 2 ? colors[i] : 0xfff6e8).fillRect(r.x0, y, w, Math.min(16, topY1 - y));
      roof.lineStyle(3, INK).strokeRect(r.x0, topY0, w, topY1 - topY0);
      const face = s.add.graphics().setDepth(DEPTH.actors + r.y1);
      face.fillStyle(0x6b3a1c).fillRect(r.x0, topY1, w, r.h);
      for (let x = r.x0 + 6; x < r.x1 - 10; x += 24) face.fillStyle(colors[i], 0.9).fillRect(x, topY1, 20, r.h * 0.55); // noren
      face.lineStyle(3, INK).strokeRect(r.x0, topY1, w, r.h);
      s.add.text(r.x0 + w / 2, topY1 + r.h * 0.3, names[i], { fontFamily: "'Reggae One', sans-serif", fontSize: '18px', color: '#fff6e8' })
        .setOrigin(0.5).setStroke('#1a0e06', 4).setDepth(DEPTH.actors + r.y1 + 0.1);
      this.light(r.x0 + w / 2, topY1 + 30, 0xffb347, 2.4, 0.3);
    });

    // lanternes de pierre (tōrō)
    for (const id of ['toro1', 'toro2', 'toro3', 'toro4']) {
      const r = regionById(id);
      const cx = (r.x0 + r.x1) / 2, foot = r.y1;
      const g = s.add.graphics().setDepth(DEPTH.actors + r.y1);
      g.fillStyle(0x8a8496).fillRect(cx - 18, foot - 18, 36, 18);
      g.fillStyle(0x7a7488).fillRect(cx - 8, foot - 50, 16, 32);
      g.fillStyle(0x8a8496).fillRect(cx - 22, foot - 70, 44, 22);
      g.fillStyle(0xffd166).fillRect(cx - 9, foot - 66, 18, 14);
      g.fillStyle(0x5e586b).fillTriangle(cx - 30, foot - 70, cx + 30, foot - 70, cx, foot - 92);
      g.lineStyle(2, INK, 0.8).strokeRect(cx - 22, foot - 70, 44, 22).strokeRect(cx - 18, foot - 18, 36, 18);
      this.light(cx, foot - 60, 0xffd166, 1.6, 0.4);
    }

    // grand torii à l'entrée
    const tw = regionById('toriiW'), te = regionById('toriiE');
    const tor = s.add.graphics().setDepth(DEPTH.actors + tw.y1);
    const h = 300, foot = tw.y1;
    for (const p of [tw, te]) {
      tor.fillStyle(VERMILION).fillRect(p.x0, foot - h, p.x1 - p.x0, h);
      tor.fillStyle(0x000000, 0.25).fillRect(p.x1 - 8, foot - h, 8, h);
      tor.fillStyle(0x1a0e06).fillRect(p.x0 - 4, foot - 20, p.x1 - p.x0 + 8, 20);
    }
    tor.fillStyle(VERMILION).fillRect(tw.x0 - 30, foot - h + 50, te.x1 - tw.x0 + 60, 18);
    tor.fillStyle(0x1a0e06).fillPoints([
      new Phaser.Math.Vector2(tw.x0 - 80, foot - h + 6), new Phaser.Math.Vector2(te.x1 + 80, foot - h + 6),
      new Phaser.Math.Vector2(te.x1 + 60, foot - h + 26), new Phaser.Math.Vector2(tw.x0 - 60, foot - h + 26),
    ], true);
    tor.fillStyle(VERMILION).fillRect(tw.x0 - 50, foot - h + 26, te.x1 - tw.x0 + 100, 14);
    this.occluders.push({ obj: tor, x0: tw.x0 - 80, x1: te.x1 + 80, top: foot - h, y: foot });
  }

  /* ------------------------------------------------------------ accessoires */

  private props(): void {
    const s = this.scene;
    const r = rng(42);
    // bambous au bord sud de la bambouseraie et sur l'île
    const clumps: [number, number][] = [];
    for (let x = 580; x < 990; x += 34 + r() * 30) clumps.push([x, 1455 + r() * 10]);
    for (let y = 520; y < 1340; y += 60 + r() * 50) clumps.push([140 + r() * 20, y]);
    for (const [x, y] of clumps) {
      const g = s.add.graphics().setDepth(DEPTH.actors + y);
      const hgt = 220 + r() * 180, lean = (r() - 0.5) * 30;
      for (let k = 0; k < 2; k++) {
        const ox = k * (8 + r() * 10);
        g.lineStyle(9, 0x4f8a3a).lineBetween(x + ox, y, x + ox + lean, y - hgt);
        g.lineStyle(9, 0x3a6a2a, 0.6).lineBetween(x + ox + 3, y, x + ox + lean + 3, y - hgt);
        for (let j = 30; j < hgt; j += 46) g.fillStyle(0x2e5a22).fillRect(x + ox + (lean * j) / hgt - 5, y - j, 10, 3);
        for (let j = 0; j < 5; j++) {
          const ly = y - hgt * (0.55 + r() * 0.45), lx = x + ox + (lean * (y - ly)) / hgt;
          g.fillStyle(0x5fa648, 0.9).fillEllipse(lx + (r() - 0.5) * 50, ly, 40, 9);
        }
      }
      this.occluders.push({ obj: g, x0: x - 40, x1: x + 60, top: y - hgt - 20, y });
    }
    // perches à lanternes le long de l'allée
    for (let y = 600; y < 1300; y += 170) {
      const x = 2258;
      const g = s.add.graphics().setDepth(DEPTH.actors + y);
      g.fillStyle(0x2a1408).fillRect(x - 3, y - 170, 6, 170);
      g.fillStyle(VERMILION).fillEllipse(x, y - 150, 26, 34);
      g.lineStyle(1.5, 0x6b0010).strokeEllipse(x, y - 150, 26, 34);
      g.fillStyle(0x1a0e06).fillRect(x - 8, y - 170, 16, 5).fillRect(x - 8, y - 133, 16, 5);
      this.light(x, y - 150, 0xff8c42, 2.2, 0.45);
      this.occluders.push({ obj: g, x0: x - 20, x1: x + 20, top: y - 175, y });
    }
    // petit sanctuaire (hokora) sur l'île
    const hg = s.add.graphics().setDepth(DEPTH.actors + 880);
    hg.fillStyle(0x5a2a12).fillRect(250, 820, 60, 60);
    hg.fillStyle(0x23202e).fillTriangle(236, 822, 324, 822, 280, 790);
    hg.fillStyle(0xfff6e8).fillRect(268, 840, 24, 30);
    hg.fillStyle(VERMILION).fillRect(244, 870, 72, 10);
    this.light(280, 850, 0xffe2b0, 1.4, 0.35);
    this.sakura(600, 1290);
    this.sakura(2200, 1300);
    // rochers autour des sources
    const rg = s.add.graphics().setDepth(DEPTH.stage + 0.4);
    const pool = regionById('pool');
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      rg.fillStyle(i % 2 ? 0x5e586b : 0x4d4a55).fillEllipse((pool.x0 + pool.x1) / 2 + Math.cos(a) * 150, (pool.y0 + pool.y1) / 2 + 30 + Math.sin(a) * 85, 46, 26);
    }
  }

  /** Grand cerisier : tronc, feuillage rose, pétales qui tombent. Transparent quand il cache quelqu'un. */
  private sakura(x: number, y: number): void {
    const s = this.scene;
    const g = s.add.graphics().setDepth(DEPTH.actors + y);
    g.fillStyle(0x000000, 0.25).fillEllipse(x, y + 4, 200, 50);
    g.fillStyle(0x3a2418).fillPoints([
      new Phaser.Math.Vector2(x - 16, y), new Phaser.Math.Vector2(x + 16, y), new Phaser.Math.Vector2(x + 10, y - 150),
      new Phaser.Math.Vector2(x + 60, y - 220), new Phaser.Math.Vector2(x + 48, y - 228), new Phaser.Math.Vector2(x, y - 170),
      new Phaser.Math.Vector2(x - 50, y - 240), new Phaser.Math.Vector2(x - 60, y - 230), new Phaser.Math.Vector2(x - 10, y - 150),
    ], true);
    const r = rng(Math.floor(x + y));
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2, d = r() * 110;
      g.fillStyle([0xffb7c5, 0xff9ab0, 0xffd1dc, 0xf28aa5][Math.floor(r() * 4)], 0.95)
        .fillCircle(x + Math.cos(a) * d * 1.3, y - 250 + Math.sin(a) * d * 0.6, 30 + r() * 26);
    }
    this.occluders.push({ obj: g, x0: x - 170, x1: x + 170, top: y - 330, y });
    s.add.particles(0, 0, 'ember', {
      x: { min: x - 160, max: x + 160 }, y: { min: y - 320, max: y - 200 },
      speedY: { min: 30, max: 70 }, speedX: { min: -40, max: 20 }, lifespan: 4000,
      scale: { start: 0.9, end: 0.5 }, alpha: { start: 0.9, end: 0 }, tint: [0xffb7c5, 0xff9ab0, 0xffd1dc],
      rotate: { min: 0, max: 360 }, frequency: 220,
    }).setDepth(DEPTH.overlay - 40);
  }

  private light(x: number, y: number, color: number, scale: number, alpha: number): void {
    const img = this.scene.add.image(x, y, 'glow').setTint(color).setScale(scale).setAlpha(alpha * 1.1)
      .setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.overlay - 60);
    this.lights.push({ img, base: alpha * 1.1, phase: Math.random() * 10 });
    this.lightSources.push({ x, y, r: scale * 80, a: Math.min(1, alpha * 2.8) });
  }

  /** Enseigne au néon (kanji), qui bourdonne et clignote de temps en temps. */
  private neon(x: number, y: number, text: string, color: string, size: number, vertical = false): void {
    const s = this.scene;
    const hex = Phaser.Display.Color.HexStringToColor(color).color;
    const label = vertical ? text.split('').join('\n') : text;
    const back = s.add.image(x, y, 'glow').setTint(hex).setScale(vertical ? 1.6 : (size * text.length) / 50, vertical ? (size * text.length) / 45 : 1.6)
      .setAlpha(0.55).setBlendMode(Phaser.BlendModes.ADD).setDepth(DEPTH.overlay - 61);
    const t = s.add.text(x, y, label, { fontFamily: "'Reggae One', sans-serif", fontSize: `${size}px`, color: '#fff6e8', align: 'center', lineSpacing: -size * 0.25 })
      .setOrigin(0.5).setStroke(color, 6).setShadow(0, 0, color, 18, true, true).setDepth(DEPTH.overlay - 59);
    if (quality.high) t.postFX.addGlow(hex, 4, 0, false, 0.1, 12);
    this.neons.push({ t, back, phase: Math.random() * 100 });
    this.lightSources.push({ x, y, r: size * (vertical ? 1.6 : text.length * 0.9), a: 0.7 });
  }

  /* ------------------------------------------------------------ animation */

  update(dt: number, clock: number, fighters: Iterable<Fighter>): void {
    this.water[0].tilePositionY -= dt * 60;
    this.water[0].tilePositionX = Math.sin(clock * 0.7) * 6;
    if (this.water[1]) { this.water[1].tilePositionX += dt * 8; this.water[1].tilePositionY += dt * 5; }
    // néons : bourdonnement, et parfois une coupure de courant d'une fraction de seconde
    for (const n of this.neons) {
      const cut = Math.sin(clock * 1.3 + n.phase) > 0.985 && Math.sin(clock * 37) > 0;
      const a = cut ? 0.25 : 0.92 + 0.08 * Math.sin(clock * 50 + n.phase);
      n.t.setAlpha(a); n.back.setAlpha(cut ? 0.1 : 0.5 + 0.06 * Math.sin(clock * 9 + n.phase));
    }
    for (const l of this.lights) l.img.setAlpha(l.base * (0.85 + 0.15 * Math.sin(clock * 7 + l.phase) * Math.sin(clock * 3.1 + l.phase * 2)));
    // ce qui cache un joueur devient transparent
    const list = [...fighters].filter((f) => f.state === 'alive' || f.state === 'ghost');
    for (const o of this.occluders) {
      const hidden = list.some((f) => f.y < o.y && f.y > o.top - 40 && f.x > o.x0 && f.x < o.x1 && f.y - f.z - 60 < o.y);
      const target = hidden ? 0.35 : 1;
      o.obj.setAlpha(o.obj.alpha + (target - o.obj.alpha) * Math.min(1, dt * 8));
    }
  }
}

