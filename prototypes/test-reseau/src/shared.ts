// Messages échangés entre la manette (téléphone) et l'écran (PC).
export type Msg =
  | { t: 'hello'; name: string }
  | { t: 'ping'; s: number }
  | { t: 'pong'; s: number }
  | { t: 'in'; x: number; y: number; down: boolean }
  | { t: 'stats'; avg: number; p95: number; min: number; lost: number };

export const PEER_PREFIX = 'bordelparty-test-';

// Lettres sans ambiguïté (pas de I, O).
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function randomCode(len = 4): string {
  let s = '';
  for (let i = 0; i < len; i++) s += LETTERS[Math.floor(Math.random() * LETTERS.length)];
  return s;
}

export function peerIdFor(code: string): string {
  return PEER_PREFIX + code.toLowerCase();
}
