// La nuit : un voile sombre posé sur l'arène, troué par les lumières (lanternes, feu, joueurs, explosions).
// Le voile vit dans la scène de l'interface (pas de zoom) et suit la caméra du monde à chaque image.
import Phaser from 'phaser';
import { VIEW_H, VIEW_W } from './geometry';

export interface LightSource { x: number; y: number; r: number; a: number }

const NIGHT = 0x0b0820;

/** Réglage « effets » : haute (lumières, lueurs, contours) ou légère (pour les PC qui rament). */
export const quality = {
  high: localStorage.getItem('bp-quality') !== 'low',
  set(high: boolean): void { this.high = high; localStorage.setItem('bp-quality', high ? 'high' : 'low'); },
};

function makeMask(scene: Phaser.Scene): void {
  if (scene.textures.exists('lightmask')) return;
  const c = scene.textures.createCanvas('lightmask', 256, 256)!;
  const ctx = c.getContext();
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.75)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  c.refresh();
}

export class Lighting {
  private rt: Phaser.GameObjects.RenderTexture;
  private brush: Phaser.GameObjects.Image;
  private flashes: (LightSource & { t: number; d: number })[] = [];
  /** Lumières fixes du décor (positions monde). */
  readonly statics: LightSource[] = [];
  /** Intensité de la nuit (0 : plein jour, 1 : noir complet). */
  night = 0.52;

  constructor(hud: Phaser.Scene, private cam: Phaser.Cameras.Scene2D.Camera) {
    makeMask(hud);
    this.rt = hud.add.renderTexture(0, 0, VIEW_W, VIEW_H).setOrigin(0).setDepth(-6);
    this.brush = hud.make.image({ key: 'lightmask', add: false });
  }

  /** Éclair bref (explosion, coup de fusil, feu d'artifice). */
  flash(x: number, y: number, r: number, d = 0.35, a = 1): void {
    this.flashes.push({ x, y, r, a, t: 0, d });
  }

  update(dt: number, dynamic: LightSource[]): void {
    const rt = this.rt;
    rt.clear();
    rt.fill(NIGHT, this.night);
    const cam = this.cam, z = cam.zoom, v = cam.worldView;
    const hole = (l: LightSource, a: number) => {
      const sx = (l.x - v.x) * z, sy = (l.y - v.y) * z, r = l.r * z;
      if (sx < -r || sy < -r || sx > VIEW_W + r || sy > VIEW_H + r) return;
      this.brush.setScale((r * 2) / 256).setAlpha(Math.min(1, a));
      rt.erase(this.brush, sx, sy);
    };
    for (const l of this.statics) hole(l, l.a);
    for (const l of dynamic) hole(l, l.a);
    for (const f of this.flashes) {
      f.t += dt;
      hole(f, f.a * (1 - f.t / f.d));
    }
    this.flashes = this.flashes.filter((f) => f.t < f.d);
  }
}
