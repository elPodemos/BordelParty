// Côté téléphone : connexion au salon, reconnexion automatique, envoi des commandes.
import Peer, { type DataConnection } from 'peerjs';
import type { AvCommand, AvConfig, AvPublic, ClientMsg, HostAction, HostMsg, InputMsg, Phase, PlayerPublic, Profile, RoundResult } from '../protocol';
import { PEER_OPTIONS, RETRYABLE, peerIdFor } from './peer';
import { Store } from './store';

export type ClientStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'refused';

export interface ClientSnapshot {
  status: ClientStatus;
  refused: 'full' | 'locked' | null;
  failures: number; // tentatives ratées d'affilée (code faux, écran fermé…)
  code: string;
  phase: Phase;
  players: PlayerPublic[];
  hostPid: string | null;
  result: RoundResult | null;
  av: AvPublic | null;
  rtt: number | null;
}

const PID_KEY = 'bp-pid';
const PROFILE_KEY = 'bp-profile';

function getPid(): string {
  let pid = localStorage.getItem(PID_KEY);
  if (!pid) {
    pid = (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).slice(0, 36);
    localStorage.setItem(PID_KEY, pid);
  }
  return pid;
}

export function loadProfile(): Profile | null {
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY) ?? 'null') as Profile | null;
    return p && typeof p.name === 'string' ? p : null;
  } catch { return null; }
}

export class ClientNet extends Store<ClientSnapshot> {
  readonly pid = getPid();
  profile: Profile = loadProfile() ?? { name: '', color: 0, acc: 'aucun' };
  private peer?: Peer;
  private ctrl?: DataConnection;
  private inp?: DataConnection;
  private retryTimer?: number;
  private seq = 0;
  private input = { x: 0, y: 0, b: 0 };
  private heartbeat?: number;
  private pingTimer?: number;

  constructor() {
    super({ status: 'idle', refused: null, failures: 0, code: '', phase: 'lobby', players: [], hostPid: null, result: null, av: null, rtt: null });
  }

  get isHost(): boolean { return this.snap.hostPid === this.pid; }

  join(code: string, profile: Profile): void {
    this.profile = profile;
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    this.set({ code, status: 'connecting', refused: null, failures: 0 });
    this.ensurePeer();
    if (!this.heartbeat) this.heartbeat = window.setInterval(() => this.flushInput(), 50);
    if (!this.pingTimer) this.pingTimer = window.setInterval(() => this.sendCtrl({ t: 'ping', s: performance.now() }), 2000);
  }

  setProfile(profile: Profile): void {
    this.profile = profile;
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    this.sendCtrl({ t: 'profile', ...profile });
  }

  hostAction(a: HostAction): void { this.sendCtrl({ t: 'host', a }); }

  /** Action ou Vérité. Faux si la connexion est coupée : rien n'est parti. */
  av(m: AvCommand | { a: 'start'; cfg: AvConfig }): boolean {
    if (!this.ctrl?.open) return false;
    this.sendCtrl({ t: 'av', m });
    return true;
  }

  /** Appelé à chaque mouvement du doigt : l'envoi est immédiat si quelque chose a changé. */
  setInput(x: number, y: number, b: number): void {
    const nx = Math.round(x * 100) / 100, ny = Math.round(y * 100) / 100;
    const changed = nx !== this.input.x || ny !== this.input.y || b !== this.input.b;
    this.input = { x: nx, y: ny, b };
    if (changed) this.flushInput();
  }

  /** Envoie l'état complet de la manette. Aussi appelé 20 fois par seconde pour rattraper un paquet perdu. */
  private flushInput(): void {
    if (!this.inp?.open || this.snap.phase !== 'playing') return;
    const msg: InputMsg = { t: 'i', q: ++this.seq, ...this.input };
    try { this.inp.send(msg); } catch { /* le canal se referme : la reconnexion s'en charge */ }
  }

  private ensurePeer(): void {
    if (this.peer && !this.peer.destroyed && !this.peer.disconnected) {
      if (this.peer.open) this.connect();
      return;
    }
    this.peer?.destroy();
    const peer = new Peer(PEER_OPTIONS);
    this.peer = peer;
    peer.on('open', () => this.connect());
    peer.on('disconnected', () => { if (!peer.destroyed) window.setTimeout(() => peer.reconnect(), 1000); });
    peer.on('error', (err) => {
      console.warn('[manette] erreur réseau', err.type);
      if (RETRYABLE.has(err.type)) this.scheduleRetry();
    });
  }

  private connect(): void {
    const peer = this.peer;
    if (!peer || !peer.open || this.snap.status === 'refused') return;
    this.ctrl?.close();
    this.inp?.close();
    const id = peerIdFor(this.snap.code);
    const metadata = { pid: this.pid };
    const ctrl = peer.connect(id, { label: 'ctrl', reliable: true, serialization: 'json', metadata });
    const inp = peer.connect(id, { label: 'input', reliable: false, serialization: 'json', metadata });
    this.ctrl = ctrl;
    this.inp = inp;

    const timeout = window.setTimeout(() => { if (!ctrl.open && this.ctrl === ctrl) { ctrl.close(); this.scheduleRetry(); } }, 7000);
    ctrl.on('open', () => {
      window.clearTimeout(timeout);
      ctrl.send({ t: 'hello', ...this.profile } satisfies ClientMsg);
      this.set({ status: 'connected', failures: 0 });
    });
    ctrl.on('data', (raw) => this.onMsg(raw as HostMsg));
    const lost = () => {
      if (this.ctrl !== ctrl || this.snap.status === 'refused') return;
      this.set({ status: 'reconnecting' });
      this.scheduleRetry();
    };
    ctrl.on('close', lost);
    ctrl.on('error', lost);
  }

  private onMsg(m: HostMsg): void {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'state') this.set({ phase: m.phase, players: m.players, hostPid: m.hostPid, result: m.result, av: m.av ?? null });
    else if (m.t === 'refused') this.set({ status: 'refused', refused: m.reason });
    else if (m.t === 'pong') this.set({ rtt: Math.round(performance.now() - m.s) });
  }

  private scheduleRetry(): void {
    if (this.retryTimer || this.snap.status === 'refused' || this.snap.status === 'idle') return;
    this.set({ failures: this.snap.failures + 1, status: this.snap.status === 'connecting' ? 'connecting' : 'reconnecting' });
    this.retryTimer = window.setTimeout(() => {
      this.retryTimer = undefined;
      this.ensurePeer();
    }, 1500);
  }

  /** Réessayer après un refus (par ex. la partie en cours vient de se terminer). */
  retry(): void {
    this.set({ status: 'connecting', refused: null, failures: 0 });
    this.ensurePeer();
  }

  private sendCtrl(msg: ClientMsg): void {
    try { if (this.ctrl?.open) this.ctrl.send(msg); } catch { /* reconnexion en cours */ }
  }
}
