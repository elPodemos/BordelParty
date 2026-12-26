// La carte du Sanctuaire : des zones rectangulaires posées au-dessus du vide, à différentes hauteurs.
// Coordonnées « au sol » : x de gauche à droite, y du fond vers l'avant. La hauteur z monte vers le haut ;
// à l'écran, un point (x, y, z) est dessiné en (x, y - z). Vue légèrement de dessus : on voit le dessus
// des zones et leur face avant.

/** Taille de l'écran (canvas). Le monde est plus grand : une caméra le parcourt. */
export const VIEW_W = 1280;
export const VIEW_H = 720;
export const WORLD_W = 2800;
export const WORLD_H = 1720;
/** Le toit du temple dépasse en haut du monde : la caméra peut monter jusque-là. */
export const WORLD_TOP = -200;

/** Profondeur relative : rapproche les distances vers l'avant/le fond (perspective). */
export const Y_SCALE = 0.62;
/** Hauteur qu'on franchit en marchant (marche d'escalier). Au-delà, c'est un mur. */
export const STEP = 26;

export const DEPTH = {
  abyss: -30,
  behind: -10,   // ce qui tombe derrière un bord
  cliff: -5,
  stage: 0,
  groove: 1,
  decals: 2,
  traps: 3,
  actors: 10,    // + y : ce qui est plus en avant passe devant
  overlay: 5000,
} as const;

export type Kind = 'sand' | 'stone' | 'wood' | 'veranda' | 'stairs' | 'earth' | 'moss' | 'bridge' | 'water' | 'dirt' | 'stall' | 'lantern' | 'temple' | 'pillar' | 'onsen';

export interface Region {
  id: string;
  x0: number; y0: number; x1: number; y1: number;
  h: number;          // hauteur du dessus (au fond pour un escalier)
  h1?: number;        // escalier : hauteur à l'avant (y1)
  kind: Kind;
  /** Dessiné avec le sol (rien ne passe derrière). Sinon trié avec les personnages. */
  flat?: boolean;
  /** Désactivé (pont cassé…) : n'existe plus pour la physique. */
  off?: boolean;
}

const R = (id: string, x0: number, y0: number, x1: number, y1: number, h: number, kind: Kind, extra: Partial<Region> = {}): Region =>
  ({ id, x0, y0, x1, y1, h, kind, flat: h === 0, ...extra });

export const VERANDA_H = 110;

export const REGIONS: Region[] = [
  // le temple : mur infranchissable au fond, et sa véranda (étage)
  R('temple', 760, 110, 2040, 262, 420, 'temple'),
  R('veranda', 700, 262, 2100, 520, VERANDA_H, 'veranda', { flat: true }),
  R('stairsW', 820, 520, 960, 650, VERANDA_H, 'stairs', { h1: 0, flat: true }),
  R('stairsE', 1840, 520, 1980, 650, VERANDA_H, 'stairs', { h1: 0, flat: true }),
  // grande cour
  R('court', 560, 520, 2240, 1260, 0, 'stone'),
  // allée des stands (à l'est) et les stands eux-mêmes, sur lesquels on peut sauter
  R('alley', 2240, 540, 2720, 1300, 0, 'dirt'),
  R('stall1', 2580, 600, 2700, 740, 80, 'stall'),
  R('stall2', 2580, 800, 2700, 940, 80, 'stall'),
  R('stall3', 2580, 1000, 2700, 1140, 80, 'stall'),
  R('stall4', 2580, 1180, 2700, 1290, 80, 'stall'),
  // le sud : bambouseraie, entrée au grand torii, sources chaudes
  R('bamboo', 560, 1260, 1000, 1470, 0, 'earth'),
  R('entry', 1000, 1260, 1900, 1430, 0, 'sand'),
  R('onsen', 1900, 1260, 2400, 1490, 0, 'stone'),
  R('pool', 2010, 1310, 2270, 1440, -30, 'onsen'),
  R('toriiW', 1236, 1372, 1268, 1396, 420, 'pillar'),
  R('toriiE', 1632, 1372, 1664, 1396, 420, 'pillar'),
  // l'île à l'ouest, séparée par la rivière, et les deux ponts
  R('island', 130, 470, 420, 1360, 0, 'moss'),
  R('river', 420, 300, 560, 1720, -40, 'water'),
  R('bridgeN', 400, 690, 580, 770, 0, 'bridge'),
  R('bridgeS', 400, 1070, 580, 1150, 0, 'bridge'),
  // lanternes de pierre : petits blocs où l'on peut grimper
  R('toro1', 640, 600, 680, 628, 70, 'lantern'),
  R('toro2', 2120, 600, 2160, 628, 70, 'lantern'),
  R('toro3', 640, 1180, 680, 1208, 70, 'lantern'),
  R('toro4', 2120, 1180, 2160, 1208, 70, 'lantern'),
];

export const regionById = (id: string): Region => REGIONS.find((r) => r.id === id)!;

function heightOf(r: Region, y: number): number {
  if (r.h1 === undefined) return r.h;
  const k = Math.min(1, Math.max(0, (y - r.y0) / (r.y1 - r.y0)));
  return r.h + (r.h1 - r.h) * k;
}

export interface Ground { h: number; region: Region | null }

/** Le sol le plus haut sous (x, y). Sans sol : h = -Infinity (le vide). */
export function groundAt(x: number, y: number): Ground {
  let best: Ground = { h: -Infinity, region: null };
  for (const r of REGIONS) {
    if (r.off || x < r.x0 || x > r.x1 || y < r.y0 || y > r.y1) continue;
    const h = heightOf(r, y);
    if (h > best.h) best = { h, region: r };
  }
  return best;
}

/** Un point où l'on peut se tenir (ni vide, ni eau). */
export function isFloor(x: number, y: number): boolean {
  const g = groundAt(x, y);
  return g.h > -Infinity && g.region?.kind !== 'water' && g.region?.kind !== 'onsen';
}

/** Distance « au sol » qui tient compte de la perspective. */
export function floorDist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, (ay - by) / Y_SCALE);
}

/** Zones de sol plat où faire apparaître des choses (armes, lanternes…). */
export const SPAWN_ZONES = ['court', 'alley', 'entry', 'island', 'bamboo', 'onsen', 'veranda'];

export function randomFloorPoint(zones = SPAWN_ZONES, margin = 40): { x: number; y: number } {
  for (let i = 0; i < 40; i++) {
    const r = regionById(zones[Math.floor(Math.random() * zones.length)]);
    const x = r.x0 + margin + Math.random() * (r.x1 - r.x0 - margin * 2);
    const y = r.y0 + margin + Math.random() * (r.y1 - r.y0 - margin * 2);
    const g = groundAt(x, y);
    if (g.region === r && isFloor(x, y)) return { x, y };
  }
  return { x: 1400, y: 900 };
}

/** Centre de la cour : point de départ de la caméra et des combattants. */
export const CENTER = { x: 1400, y: 890 };
