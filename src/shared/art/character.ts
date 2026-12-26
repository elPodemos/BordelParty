// Personnage « Chibi Taisho » dessiné en SVG : même rendu sur le téléphone, le salon et le jeu.
// Pieds en (0, 0), regard vers la droite. Les motifs de haori changent avec la couleur du joueur.
import { type AccessoryId, PLAYER_COLORS } from '../protocol';

export type Pose = 'idle' | 'jump' | 'dash' | 'punch';

const INK = '#1a0e06';
const SKIN = '#ffe2cc';
const CREAM = '#fff6e8';
const NAVY = '#24284a';
const GOLD = '#ffb347';
const RED = '#e0002a';
const IRIS = ['#b3122e', '#9a6b00', '#0b7a5b', '#1b6aa5', '#7a3cb8', '#b8501a', '#4a5578', '#7a5a3c'];
const PATTERNS = ['seigaiha', 'yagasuri', 'kikko', 'sakura'] as const;

const HEAD_R = 31, HEAD_CY = -120, HEAD_CX = 4, SHOULDER_Y = -84, ARM_L = 34, ARM_W = 14;

type Attrs = Record<string, string | number>;
const f1 = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
function el(tag: string, attrs: Attrs, children = ''): string {
  const a = Object.entries(attrs).map(([k, v]) => `${k}="${typeof v === 'number' ? f1(v) : v}"`).join(' ');
  return `<${tag} ${a}>${children}</${tag}>`;
}
const g = (children: string, transform?: string) => el('g', transform ? { transform } : {}, children);

function patternDef(color: number): string {
  const c = PLAYER_COLORS[color];
  const kind = PATTERNS[color % PATTERNS.length];
  let body = '';
  let w = 20, h = 12;
  if (kind === 'seigaiha') {
    body = el('rect', { x: 0, y: 0, width: 20, height: 12, fill: c });
    for (const [cx, cy] of [[10, 6], [0, 12], [20, 12]]) for (const r of [10, 7, 4])
      body += el('circle', { cx, cy, r, fill: c, stroke: '#fff', 'stroke-width': 1.4, 'stroke-opacity': 0.55 });
  } else if (kind === 'yagasuri') {
    w = 16; h = 16;
    body = el('rect', { x: 0, y: 0, width: 16, height: 16, fill: c }) + el('path', { d: 'M0 0 L8 6 L16 0 L16 6 L8 12 L0 6 Z', fill: '#fff', opacity: 0.4 });
  } else if (kind === 'kikko') {
    w = 18; h = 31.2;
    body = el('rect', { x: 0, y: 0, width: 18, height: 31.2, fill: c }) +
      el('path', { d: 'M4.5 0 L13.5 0 L18 7.8 L13.5 15.6 L4.5 15.6 L0 7.8 Z M4.5 15.6 L0 23.4 L4.5 31.2 M13.5 15.6 L18 23.4 L13.5 31.2', fill: 'none', stroke: '#fff', 'stroke-width': 1.4, 'stroke-opacity': 0.55 });
  } else {
    w = 22; h = 22;
    body = el('rect', { x: 0, y: 0, width: 22, height: 22, fill: c });
    for (const [fx, fy] of [[6, 6], [17, 17]]) for (let a = 0; a < 5; a++) {
      const ang = (a * 72 * Math.PI) / 180;
      body += el('circle', { cx: fx + Math.cos(ang) * 2.6, cy: fy + Math.sin(ang) * 2.6, r: 2.2, fill: '#fff', opacity: 0.55 });
    }
  }
  return el('pattern', { id: 'haori', width: w, height: h, patternUnits: 'userSpaceOnUse' }, body);
}

function arm(angle: number, fist: boolean): string {
  const sleeve = el('polygon', { points: `${-ARM_W / 2},0 ${ARM_W / 2},0 ${ARM_W},${ARM_L} ${-ARM_W},${ARM_L}`, fill: 'url(#haori)', stroke: INK, 'stroke-width': 2.5, 'stroke-linejoin': 'round' });
  const hand = el('circle', { cx: 0, cy: ARM_L + 5, r: fist ? 8 : 7, fill: SKIN, stroke: INK, 'stroke-width': 2.5 });
  return g(hand + sleeve, `rotate(${angle})`);
}

function legs(pose: Pose): string {
  const pts = pose === 'jump' ? '-20,-40 20,-40 30,-16 -30,-16' : pose === 'dash' ? '-20,-40 20,-40 14,0 -46,0' : '-20,-40 20,-40 30,0 -30,0';
  return el('polygon', { points: pts, fill: NAVY, stroke: INK, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }) +
    el('path', { d: 'M -6 -38 L -10 -4 M 8 -38 L 12 -4', stroke: '#3a3f6a', 'stroke-width': 2.5, fill: 'none' });
}

function torso(): string {
  return el('rect', { x: -15, y: -88, width: 30, height: 50, fill: '#f0e3cf', stroke: INK, 'stroke-width': 2.5 }) +
    el('rect', { x: -15, y: -56, width: 30, height: 8, fill: GOLD, stroke: INK, 'stroke-width': 2 }) +
    el('polygon', { points: '-25,-88 -5,-88 -9,-34 -33,-34', fill: 'url(#haori)', stroke: INK, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }) +
    el('polygon', { points: '6,-88 25,-88 33,-34 9,-34', fill: 'url(#haori)', stroke: INK, 'stroke-width': 2.5, 'stroke-linejoin': 'round' });
}

type Mood = 'calm' | 'angry' | 'happy' | 'dead' | 'hurt' | 'blink' | 'scared' | 'laugh' | 'dizzy';

/** Iris et pupilles seuls : une pièce à part dans le jeu, pour que le regard bouge. */
function irises(cx: number, cy: number, r: number, iris: string, k = 0.78): string {
  let s = '';
  const ey = cy + r * 0.08, rx = r * 0.15, ry = r * 0.22;
  for (const x of [cx + r * 0.02, cx + r * 0.5]) {
    s += el('ellipse', { cx: x + 1, cy: ey + 1, rx: rx * k, ry: ry * (k + 0.04), fill: iris });
    s += el('ellipse', { cx: x + 1, cy: ey + 2, rx: rx * k * 0.52, ry: ry * k * 0.58, fill: INK });
    s += el('circle', { cx: x - rx * 0.25, cy: ey - ry * 0.32, r: rx * 0.32, fill: '#fff' });
  }
  return s;
}

/** split : sans les iris (dessinés à part). */
function face(cx: number, cy: number, r: number, mood: Mood, iris: string, split = false): string {
  let s = '';
  const ex = [cx + r * 0.02, cx + r * 0.5];
  const ey = cy + r * 0.08, rx = r * 0.15, ry = r * 0.22;
  if (mood === 'dead') {
    for (const x of ex) s += el('path', { d: `M ${f1(x - 6)} ${f1(ey - 6)} l 12 12 m 0 -12 l -12 12`, stroke: INK, 'stroke-width': 3.2, 'stroke-linecap': 'round' });
    s += el('path', { d: `M ${f1(cx + r * 0.08)} ${f1(cy + r * 0.52)} q 9 6 18 0`, fill: 'none', stroke: INK, 'stroke-width': 2.5 });
    s += el('ellipse', { cx: cx + r * 0.3, cy: cy + r * 0.66, rx: 4.5, ry: 6.5, fill: '#ff6b8a', stroke: INK, 'stroke-width': 1.5 });
    return s;
  }
  if (mood === 'hurt') {
    // yeux plissés « > < », bouche tordue, goutte de sueur
    s += el('path', { d: `M ${f1(ex[0] - 6)} ${f1(ey - 6)} l 9 6 l -9 6 M ${f1(ex[1] + 6)} ${f1(ey - 6)} l -9 6 l 9 6`, fill: 'none', stroke: INK, 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    s += el('path', { d: `M ${f1(cx + r * 0.04)} ${f1(cy + r * 0.58)} q 5 -6 10 0 q 5 6 10 0`, fill: 'none', stroke: INK, 'stroke-width': 2.5, 'stroke-linecap': 'round' });
    s += el('path', { d: `M ${f1(cx - r * 0.7)} ${f1(cy - r * 0.35)} q -6 9 0 12 q 6 -3 0 -12 z`, fill: '#9fe0ff', stroke: INK, 'stroke-width': 1.5 });
    return s;
  }
  if (mood === 'dizzy') {
    // yeux en spirale, bouche molle
    for (const x of ex) {
      let d = `M ${f1(x)} ${f1(ey)}`;
      for (let i = 1; i <= 16; i++) { const a = i * 0.8, q = i * 0.42; d += ` L ${f1(x + Math.cos(a) * q)} ${f1(ey + Math.sin(a) * q)}`; }
      s += el('ellipse', { cx: x, cy: ey, rx: rx * 1.35, ry: ry * 1.1, fill: '#fff', stroke: INK, 'stroke-width': 2 }) + el('path', { d, fill: 'none', stroke: INK, 'stroke-width': 1.7 });
    }
    return s + el('path', { d: `M ${f1(cx + r * 0.04)} ${f1(cy + r * 0.56)} q 4 -5 8 0 t 8 0 t 6 0`, fill: 'none', stroke: INK, 'stroke-width': 2.5, 'stroke-linecap': 'round' });
  }
  const closed = mood === 'blink' || mood === 'laugh';
  const wide = mood === 'scared' ? 1.2 : 1;
  for (const x of ex) {
    if (closed) {
      const q = mood === 'laugh' ? -9 : 5;
      s += el('path', { d: `M ${f1(x - 6)} ${f1(ey + 2)} q 6 ${q} 12 0`, fill: 'none', stroke: INK, 'stroke-width': 3, 'stroke-linecap': 'round' });
    } else s += el('ellipse', { cx: x, cy: ey, rx: rx * wide, ry: ry * wide, fill: '#fff', stroke: INK, 'stroke-width': 2 });
  }
  if (!closed && !split) s += irises(cx, cy, r, iris);
  if (mood === 'laugh') s += el('path', { d: `M ${f1(cx + r * 0.02)} ${f1(cy + r * 0.44)} q 11 3 22 0 q -2 16 -11 16 q -9 0 -11 -16 z`, fill: '#7a0016', stroke: INK, 'stroke-width': 2, 'stroke-linejoin': 'round' });
  if (mood === 'scared') {
    s += el('ellipse', { cx: cx + r * 0.3, cy: cy + r * 0.6, rx: 6, ry: 5, fill: '#7a0016', stroke: INK, 'stroke-width': 2 });
    s += el('path', { d: `M ${f1(ex[0] - 7)} ${f1(ey - ry - 5)} l 11 -4 M ${f1(ex[1] + 7)} ${f1(ey - ry - 5)} l -11 -4`, stroke: INK, 'stroke-width': 2.8, 'stroke-linecap': 'round' });
    s += el('path', { d: `M ${f1(cx - r * 0.7)} ${f1(cy - r * 0.2)} q -6 9 0 12 q 6 -3 0 -12 z`, fill: '#9fe0ff', stroke: INK, 'stroke-width': 1.5 });
    return s;
  }
  if (mood === 'angry') {
    s += el('path', { d: `M ${f1(ex[0] - 8)} ${f1(ey - ry - 8)} L ${f1(ex[0] + 8)} ${f1(ey - ry - 2)} M ${f1(ex[1] - 8)} ${f1(ey - ry - 2)} L ${f1(ex[1] + 8)} ${f1(ey - ry - 8)}`, stroke: INK, 'stroke-width': 3.2, 'stroke-linecap': 'round' });
    s += el('path', { d: `M ${f1(cx + r * 0.08)} ${f1(cy + r * 0.5)} l 18 -2 l -2 10 q -7 4 -14 1 z`, fill: '#7a0016', stroke: INK, 'stroke-width': 2, 'stroke-linejoin': 'round' });
    s += el('path', { d: `M ${f1(cx + r * 0.08 + 2)} ${f1(cy + r * 0.5 + 1)} l 14 -1.6 l -0.6 3.4 l -13 1 z`, fill: '#fff' });
  } else if (mood === 'happy') {
    s += el('path', { d: `M ${f1(cx + r * 0.08)} ${f1(cy + r * 0.5)} q 9 12 18 0 z`, fill: '#7a0016', stroke: INK, 'stroke-width': 2 });
  } else if (mood !== 'laugh') {
    s += el('path', { d: `M ${f1(cx + r * 0.12)} ${f1(cy + r * 0.52)} q 7 6 14 0`, fill: 'none', stroke: INK, 'stroke-width': 2.5, 'stroke-linecap': 'round' });
  }
  s += el('ellipse', { cx: ex[0] - r * 0.14, cy: ey + r * 0.34, rx: 6, ry: 3.2, fill: '#ff7aa8', opacity: 0.7 });
  s += el('ellipse', { cx: ex[1] + r * 0.16, cy: ey + r * 0.34, rx: 6, ry: 3.2, fill: '#ff7aa8', opacity: 0.7 });
  return s;
}

function hairBack(cx: number, cy: number, r: number, tip: string): string {
  const pts: string[] = [];
  const n = 11;
  for (let i = 0; i <= n; i++) {
    const a = Math.PI + (i / n) * Math.PI;
    const rr = r * (i % 2 ? 1.32 : 1.02);
    pts.push(`${f1(cx + Math.cos(a) * rr)},${f1(cy - 4 + Math.sin(a) * rr)}`);
  }
  pts.push(`${f1(cx + r)},${f1(cy + r * 0.2)}`, `${f1(cx - r * 1.05)},${f1(cy + r * 0.45)}`);
  let s = el('polygon', { points: pts.join(' '), fill: '#1c1a2b', stroke: INK, 'stroke-width': 2.5, 'stroke-linejoin': 'round' });
  for (let i = 1; i < n; i += 2) {
    const a = Math.PI + (i / n) * Math.PI;
    s += el('circle', { cx: cx + Math.cos(a) * r * 1.32, cy: cy - 4 + Math.sin(a) * r * 1.32, r: 4.5, fill: tip });
  }
  return s;
}

function hairFront(cx: number, cy: number, r: number): string {
  // frange en pointes, au-dessus des yeux pour garder le regard lisible même en petit
  return el('path', { d: `M ${f1(cx - r * 1.02)} ${f1(cy - r * 0.34)} a ${f1(r * 1.02)} ${f1(r * 1.02)} 0 0 1 ${f1(2.04 * r)} 0 l -5 6 l -6 -6 l -6 8 l -7 -8 l -6 8 l -7 -8 l -5 7 l -6 -7 z`, fill: '#1c1a2b', stroke: INK, 'stroke-width': 2.5, 'stroke-linejoin': 'round' });
}

/** Pans du bandeau, derrière la tête : ils flottent avec les cheveux. */
function hachimakiTails(cx: number, cy: number, r: number): string {
  const y = cy - r * 0.5;
  return el('path', { d: `M ${f1(cx - r * 0.9)} ${f1(y + 4)} q -16 4 -26 18 l 8 2 q 6 -10 18 -12 M ${f1(cx - r * 0.9)} ${f1(y + 4)} q -18 -2 -30 8 l 6 5 q 10 -7 24 -5`, fill: CREAM, stroke: INK, 'stroke-width': 2 });
}

/** split : sans les pans du bandeau (dessinés avec les cheveux). */
function accessory(kind: AccessoryId, cx: number, cy: number, r: number, split = false): string {
  const side = (inner: string, rot: number, dy = -0.25) => g(inner, `translate(${f1(cx - r * 0.78)} ${f1(cy + r * dy)}) rotate(${rot})`);
  switch (kind) {
    case 'kitsune':
      return side(
        el('ellipse', { cx: 0, cy: 0, rx: r * 0.42, ry: r * 0.52, fill: '#fff', stroke: INK, 'stroke-width': 2.5 }) +
        el('path', { d: `M ${f1(-r * 0.38)} ${f1(-r * 0.3)} l 6 -16 l 6 14 M ${f1(r * 0.38)} ${f1(-r * 0.3)} l -6 -16 l -6 14`, fill: '#fff', stroke: INK, 'stroke-width': 2.5 }) +
        el('path', { d: 'M -10 -4 q 4 -4 8 0 M 2 -4 q 4 -4 8 0', stroke: INK, 'stroke-width': 2, fill: 'none' }) +
        el('path', { d: 'M -12 -14 q 4 4 0 10 M 12 -14 q -4 4 0 10 M -3 8 l 3 4 l 3 -4', stroke: RED, 'stroke-width': 2.5, fill: 'none' }), -22);
    case 'oni':
      return side(
        el('ellipse', { cx: 0, cy: 0, rx: r * 0.42, ry: r * 0.5, fill: '#d7263d', stroke: INK, 'stroke-width': 2.5 }) +
        el('path', { d: 'M -10 -14 l -4 -14 l 8 10 M 10 -14 l 4 -14 l -8 10', fill: GOLD, stroke: INK, 'stroke-width': 2 }) +
        el('path', { d: 'M -10 -4 l 7 3 M 10 -4 l -7 3', stroke: INK, 'stroke-width': 3 }) +
        el('path', { d: 'M -9 8 l 18 0 l -3 6 l -3 -4 l -3 4 l -3 -4 l -3 4 z', fill: '#fff', stroke: INK, 'stroke-width': 1.5 }), -22);
    case 'tengu':
      return side(
        el('ellipse', { cx: 0, cy: 0, rx: r * 0.4, ry: r * 0.48, fill: '#b5171f', stroke: INK, 'stroke-width': 2.5 }) +
        el('path', { d: 'M -2 -2 q -10 -8 -26 -26 q 6 18 18 30 z', fill: '#b5171f', stroke: INK, 'stroke-width': 2.5 }) +
        el('path', { d: 'M -12 -10 l 8 3 M 8 -10 l -6 3', stroke: CREAM, 'stroke-width': 3 }), -10, -0.2);
    case 'hachimaki': {
      const y = cy - r * 0.5;
      return el('path', { d: `M ${f1(cx - r * 0.98)} ${f1(y)} q ${f1(r)} -6 ${f1(2 * r * 0.99)} 0 l 0 9 q ${f1(-r)} -6 ${f1(-2 * r * 0.99)} 0 z`, fill: CREAM, stroke: INK, 'stroke-width': 2 }) +
        el('circle', { cx: cx + r * 0.55, cy: y + 2, r: 4.5, fill: RED }) +
        (split ? '' : hachimakiTails(cx, cy, r));
    }
    case 'sugegasa': {
      const y = cy - r * 0.55;
      return el('polygon', { points: `${f1(cx - r * 1.55)},${f1(y)} ${f1(cx + r * 1.55)},${f1(y)} ${f1(cx)},${f1(y - r * 0.9)}`, fill: '#d9b26b', stroke: INK, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }) +
        el('path', { d: `M ${f1(cx)} ${f1(y - r * 0.9)} L ${f1(cx - r * 0.75)} ${f1(y)} M ${f1(cx)} ${f1(y - r * 0.9)} L ${f1(cx)} ${f1(y)} M ${f1(cx)} ${f1(y - r * 0.9)} L ${f1(cx + r * 0.75)} ${f1(y)}`, stroke: '#a17c3a', 'stroke-width': 2 });
    }
    case 'fleurs': {
      let s = '';
      for (let i = 0; i < 7; i++) {
        const a = Math.PI * (1.1 + i * 0.13);
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        const col = ['#ffb7d0', '#fff', '#ff8fb8'][i % 3];
        for (let k = 0; k < 5; k++) {
          const ang = (k * 72 * Math.PI) / 180;
          s += el('circle', { cx: x + Math.cos(ang) * 4, cy: y + Math.sin(ang) * 4, r: 3.6, fill: col, stroke: INK, 'stroke-width': 1 });
        }
        s += el('circle', { cx: x, cy: y, r: 2.4, fill: GOLD });
      }
      return s;
    }
    default:
      return '';
  }
}

function held(kind: AccessoryId, hx: number, hy: number): string {
  if (kind === 'eventail') {
    const pt = (a: number) => `${f1(hx + Math.cos((a * Math.PI) / 180) * 30)} ${f1(hy + Math.sin((a * Math.PI) / 180) * 30)}`;
    let ribs = '';
    for (let i = 0; i < 7; i++) ribs += el('path', { d: `M ${f1(hx)} ${f1(hy)} L ${pt(-150 + i * 20)}`, stroke: '#6b3a1c', 'stroke-width': 1.5 });
    return el('path', { d: `M ${f1(hx)} ${f1(hy)} L ${pt(-150)} A 30 30 0 0 1 ${pt(-30)} Z`, fill: '#ff5a36', stroke: INK, 'stroke-width': 2 }) + ribs;
  }
  if (kind === 'lanterne') {
    return el('line', { x1: hx, y1: hy, x2: hx, y2: hy + 10, stroke: INK, 'stroke-width': 2 }) +
      el('ellipse', { cx: hx, cy: hy + 26, rx: 12, ry: 16, fill: '#ff5a36', stroke: INK, 'stroke-width': 2 }) +
      el('path', { d: `M ${f1(hx - 12)} ${f1(hy + 26)} h 24 M ${f1(hx - 10)} ${f1(hy + 18)} h 20 M ${f1(hx - 10)} ${f1(hy + 34)} h 20`, stroke: '#4a0d0d', 'stroke-width': 1.2 });
  }
  return '';
}

export interface CharacterOptions {
  color: number;
  acc: AccessoryId;
  pose?: Pose;
  /** Remplace l'expression de la pose (clignement, rire…). */
  mood?: 'blink' | 'laugh' | 'scared' | 'dizzy' | 'hurt';
  /** Largeur en pixels de l'image produite (la hauteur suit). */
  width?: number;
}

/** Cadre commun à toutes les poses, centré sur les pieds (0, 0) pour pouvoir retourner le dessin. */
export const CHAR_VIEWBOX = { x: -100, y: -200, w: 200, h: 216 };

export function characterSvg({ color, acc, pose = 'idle', width = 180, mood: forced }: CharacterOptions): string {
  const tip = PLAYER_COLORS[color] ?? PLAYER_COLORS[0];
  const mood: Mood = forced ?? (pose === 'idle' ? 'calm' : pose === 'jump' ? 'happy' : 'angry');
  const [backA, frontA] = ({ idle: [14, -12], punch: [48, -88], dash: [70, 58], jump: [128, -128] } as const)[pose];
  let head = hairBack(HEAD_CX, HEAD_CY, HEAD_R, tip);
  head += el('circle', { cx: HEAD_CX, cy: HEAD_CY, r: HEAD_R, fill: SKIN, stroke: INK, 'stroke-width': 2.5 });
  head += face(HEAD_CX, HEAD_CY, HEAD_R, mood, IRIS[color] ?? IRIS[0]);
  head += hairFront(HEAD_CX, HEAD_CY, HEAD_R);
  head += accessory(acc, HEAD_CX, HEAD_CY, HEAD_R);

  let body = g(arm(backA, false), `translate(-15 ${SHOULDER_Y})`) + legs(pose) + torso() + head + g(arm(frontA, pose === 'punch'), `translate(13 ${SHOULDER_Y})`);
  if ((acc === 'eventail' || acc === 'lanterne') && pose === 'idle') {
    const a = (frontA * Math.PI) / 180;
    body += held(acc, 13 - Math.sin(a) * (ARM_L + 4), SHOULDER_Y + Math.cos(a) * (ARM_L + 4));
  }
  const tf = pose === 'punch' ? 'rotate(7 0 -30)' : pose === 'dash' ? 'rotate(16 0 0)' : '';
  const vb = CHAR_VIEWBOX;
  const height = Math.round((width * vb.h) / vb.w);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}"><defs>${patternDef(color)}</defs>${g(body, tf || undefined)}</svg>`;
}

export function characterDataUrl(opts: CharacterOptions): string {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(characterSvg(opts));
}

export type Part = 'head' | 'torso' | 'arm' | 'legs';

/** Morceaux du personnage pour les morts (chacun centré sur son milieu). */
export function partDataUrl(part: Part, color: number, acc: AccessoryId): string {
  const tip = PLAYER_COLORS[color] ?? PLAYER_COLORS[0];
  let vb: [number, number, number, number];
  let body: string;
  if (part === 'head') {
    vb = [-56, -62, 112, 104];
    body = hairBack(0, 0, HEAD_R, tip) + el('circle', { cx: 0, cy: 0, r: HEAD_R, fill: SKIN, stroke: INK, 'stroke-width': 2.5 }) +
      face(0, 0, HEAD_R, 'dead', '#000') + hairFront(0, 0, HEAD_R) + accessory(acc, 0, 0, HEAD_R) +
      el('path', { d: 'M -8 28 q 8 6 16 0 l -2 10 q -6 4 -12 0 z', fill: RED });
  } else if (part === 'torso') {
    vb = [-38, -92, 76, 62];
    body = torso() + el('ellipse', { cx: 0, cy: -88, rx: 12, ry: 5, fill: RED }) + el('ellipse', { cx: 0, cy: -36, rx: 14, ry: 5, fill: RED });
  } else if (part === 'arm') {
    vb = [-16, -4, 32, 50];
    body = arm(0, false) + el('ellipse', { cx: 0, cy: 0, rx: 7, ry: 3.5, fill: RED });
  } else {
    vb = [-34, -44, 68, 48];
    body = legs('idle') + el('ellipse', { cx: 0, cy: -40, rx: 16, ry: 5, fill: RED });
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${vb[2] * 2}" height="${vb[3] * 2}" viewBox="${vb.join(' ')}"><defs>${patternDef(color)}</defs>${body}</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

/* ------------------------------------------------------------ squelette animé (jeu) */

/** Pièces du personnage articulé : chacune tourne autour de son pivot. */
export const RIG_MOODS = ['calm', 'angry', 'happy', 'hurt', 'blink', 'scared', 'laugh', 'dizzy'] as const;
export type RigMood = (typeof RIG_MOODS)[number];
/** portrait-* : tête complète pour le bandeau des joueurs. Les autres se superposent dans le jeu. */
export type RigPiece = `head-${RigMood}` | 'portrait-calm' | 'portrait-angry' | 'portrait-hurt' | 'hair' | 'eyes' | 'wounds' | 'coat'
  | 'torso' | 'armB' | 'armF' | 'fist' | 'legB' | 'legF';
export const RIG_PIECES: RigPiece[] = [...RIG_MOODS.map((m) => `head-${m}` as const), 'portrait-calm', 'portrait-angry', 'portrait-hurt',
  'hair', 'eyes', 'wounds', 'coat', 'torso', 'armB', 'armF', 'fist', 'legB', 'legF'];
/** Points d'attache dans le repère du personnage (pieds en 0, 0). */
export const RIG = { hipY: -40, hipB: -7, hipF: 8, shoulderB: [-15, -84], shoulderF: [13, -84], neck: [0, -90], armLen: 46 } as const;
/** Pixels de texture par unité de dessin (plus net quand la caméra zoome). */
export const RIG_RES = 2;

const RIG_VB: Record<'head' | 'hair' | 'coat' | 'torso' | 'arm' | 'leg', [number, number, number, number]> = {
  head: [-64, -74, 128, 118],   // centre de la tête en (0, 0), pivot au cou (-4, 30)
  hair: [-64, -74, 128, 118],   // même cadre, pivot à l'arrière du crâne
  coat: [-50, -4, 100, 76],     // pan arrière du haori, pivot aux épaules (0, 0)
  torso: [-36, -92, 72, 62],    // pivot à la taille (0, -40)
  arm: [-34, -6, 68, 80],       // pivot à l'épaule (0, 0) ; large pour l'éventail et la lanterne
  leg: [-19, -4, 38, 50],       // pivot à la hanche (0, 0)
};
const PIVOT = { head: [-4, 30], hair: [-4, 6], coat: [0, 0], torso: [0, -40], arm: [0, 0], leg: [0, 0] } as const;

const kindOf = (p: RigPiece) => (/^(head|portrait|eyes|wounds)/.test(p) ? 'head' : p === 'hair' ? 'hair' : p === 'coat' ? 'coat' : p === 'torso' ? 'torso' : p.startsWith('leg') ? 'leg' : 'arm');

/** Origine (0..1) de la texture d'une pièce, pour que Phaser la fasse tourner autour du pivot. */
export function rigOrigin(p: RigPiece): [number, number] {
  const k = kindOf(p), vb = RIG_VB[k], pv = PIVOT[k];
  return [(pv[0] - vb[0]) / vb[2], (pv[1] - vb[1]) / vb[3]];
}

function leg(back: boolean): string {
  const fill = back ? '#1a1d38' : NAVY;
  return el('ellipse', { cx: 3, cy: 41, rx: 10, ry: 4.5, fill: '#5a3a22', stroke: INK, 'stroke-width': 2 }) +
    el('polygon', { points: '-11,0 11,0 15,39 -14,39', fill, stroke: INK, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }) +
    el('path', { d: 'M 1 3 L 2 36', stroke: back ? '#2a2e52' : '#3a3f6a', 'stroke-width': 2.5, fill: 'none' });
}

export function rigPieceDataUrl(piece: RigPiece, color: number, acc: AccessoryId): string {
  const tip = PLAYER_COLORS[color] ?? PLAYER_COLORS[0];
  const k = kindOf(piece), vb = RIG_VB[k];
  let body = '';
  if (k === 'head') {
    const iris = IRIS[color] ?? IRIS[0];
    if (piece === 'eyes') body = irises(0, 0, HEAD_R, iris, 0.66);
    else if (piece === 'wounds') {
      // bleu à la pommette, griffures et pansement : apparaissent avec les dégâts
      body = el('ellipse', { cx: 21, cy: 13, rx: 6, ry: 4, fill: '#8a3a8f', opacity: 0.55 }) +
        el('path', { d: 'M -18 4 l 9 7 M -20 9 l 9 7 M -14 0 l 8 6', stroke: '#c2001f', 'stroke-width': 1.8, 'stroke-linecap': 'round' }) +
        g(el('rect', { x: -8, y: -3.5, width: 16, height: 7, rx: 3, fill: '#f3cfa0', stroke: INK, 'stroke-width': 1.5 }) + el('rect', { x: -2.5, y: -3, width: 5, height: 6, fill: '#e0ad74' }), 'translate(-14 19) rotate(24)') +
        el('path', { d: 'M 12 21 q 1 5 0 8', stroke: '#c2001f', 'stroke-width': 2.4, 'stroke-linecap': 'round' });
    } else {
      const full = piece.startsWith('portrait'), mood = piece.split('-')[1] as Mood;
      body = (full ? hairBack(0, 0, HEAD_R, tip) : '') + el('circle', { cx: 0, cy: 0, r: HEAD_R, fill: SKIN, stroke: INK, 'stroke-width': 2.5 }) +
        face(0, 0, HEAD_R, mood, iris, !full) + hairFront(0, 0, HEAD_R) + accessory(acc, 0, 0, HEAD_R, !full);
    }
  } else if (k === 'hair') {
    body = (acc === 'hachimaki' ? hachimakiTails(0, 0, HEAD_R) : '') + hairBack(0, 0, HEAD_R, tip);
  } else if (k === 'coat') {
    const pts = '-22,0 22,0 34,52 22,60 10,53 -2,63 -14,55 -26,65 -40,54';
    body = el('polygon', { points: pts, fill: 'url(#haori)', stroke: INK, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }) +
      el('polygon', { points: pts, fill: '#000', opacity: 0.3 });
  } else if (k === 'torso') {
    body = torso();
  } else if (k === 'leg') {
    body = leg(piece === 'legB');
  } else {
    body = arm(0, piece === 'fist');
    if (piece === 'armB') body += el('polygon', { points: `${-ARM_W / 2},0 ${ARM_W / 2},0 ${ARM_W},${ARM_L} ${-ARM_W},${ARM_L}`, fill: '#000', opacity: 0.22 });
    if (piece === 'armF' && (acc === 'eventail' || acc === 'lanterne')) body += held(acc, 0, ARM_L + 4);
  }
  const w = vb[2] * RIG_RES, h = vb[3] * RIG_RES;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${vb.join(' ')}"><defs>${patternDef(color)}</defs>${body}</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
