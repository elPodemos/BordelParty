// Géométrie de l'estrade (vue légèrement de dessus : un trapèze) et ordre d'affichage.

export const WORLD_W = 1280;
export const WORLD_H = 720;

export const TL = { x: 250, y: 250 };
export const TR = { x: 1030, y: 250 };
export const BR = { x: 1150, y: 620 };
export const BL = { x: 130, y: 620 };
export const STAGE_THICKNESS = 56;

/** Profondeur relative à l'écran : rapproche les distances verticales (perspective). */
export const Y_SCALE = 0.62;

export const DEPTH = {
  behind: -10,   // ce qui tombe derrière l'estrade
  stage: 0,
  groove: 1,
  decals: 2,
  traps: 3,
  actors: 10,    // + y : ce qui est plus bas à l'écran passe devant
  overlay: 5000,
  hud: 100_000,
} as const;

/** Bords gauche et droit de l'estrade à la hauteur y. */
export function edges(y: number): [number, number] {
  const v = (y - TL.y) / (BL.y - TL.y);
  return [TL.x + (BL.x - TL.x) * v, TR.x + (BR.x - TR.x) * v];
}

/** Point de l'estrade : u de gauche (0) à droite (1), v du fond (0) au bord avant (1). */
export function pt(u: number, v: number): { x: number; y: number } {
  const y = TL.y + (BL.y - TL.y) * v;
  const [l, r] = edges(y);
  return { x: l + (r - l) * u, y };
}

export function uv(x: number, y: number): { u: number; v: number } {
  const v = (y - TL.y) / (BL.y - TL.y);
  const [l, r] = edges(y);
  return { u: (x - l) / (r - l), v };
}

/** Le point (x, y) est-il sur l'estrade ? */
export function onStage(x: number, y: number): boolean {
  if (y < TL.y || y > BL.y) return false;
  const [l, r] = edges(y);
  return x >= l && x <= r;
}

export function quad(u0: number, v0: number, u1: number, v1: number): { x: number; y: number }[] {
  return [pt(u0, v0), pt(u1, v0), pt(u1, v1), pt(u0, v1)];
}

/** Distance « au sol » qui tient compte de la perspective. */
export function floorDist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, (ay - by) / Y_SCALE);
}
