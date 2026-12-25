import type { PeerOptions } from 'peerjs';

// Les identifiants PeerJS sont publics sur le serveur de mise en relation gratuit :
// un préfixe propre au jeu évite les collisions avec d'autres applications.
const PEER_PREFIX = 'bordelparty-v1-';

// Lettres sans ambiguïté (ni I ni O).
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function randomCode(len = 4): string {
  let s = '';
  for (let i = 0; i < len; i++) s += LETTERS[Math.floor(Math.random() * LETTERS.length)];
  return s;
}

export function normalizeCode(v: string): string {
  return v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
}

export function peerIdFor(code: string): string {
  return PEER_PREFIX + code.toLowerCase();
}

export const PEER_OPTIONS: PeerOptions = { debug: 1 };

/** Erreurs PeerJS après lesquelles il vaut la peine de réessayer. */
export const RETRYABLE = new Set(['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected', 'peer-unavailable', 'webrtc']);
