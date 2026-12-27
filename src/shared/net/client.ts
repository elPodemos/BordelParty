// Côté téléphone : connexion au salon, reconnexion automatique, envoi des commandes.
import Peer, { type DataConnection } from 'peerjs';
import type { AvCommand, AvConfig, AvPublic, ClientMsg, HostAction, HostMsg, InputMsg, Phase, PlayerPublic, Profile, Refusal, RoundResult } from '../protocol';
import { PEER_OPTIONS, RETRYABLE, normalizeCode, peerIdFor } from './peer';
import { Store } from './store';

export type ClientStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'refused';

export interface ClientSnapshot {
  status: ClientStatus;
  refused: Refusal | null;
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
const LAST_KEY = 'bp-last';           // dernier salon rejoint, pour y revenir sans rien retaper
const LAST_MS = 12 * 3600_000;

function getPid(fresh = false): string {
  let pid = localStorage.getItem(PID_KEY);
  if (!pid || fresh) {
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
  pid = getPid();
  /** Ce téléphone joue déjà ici, et vient de scanner le QR de quelqu'un d'autre. */
  swap: { code: string; pid: string } | null = null;
  private resume = false;  // on reprend une place existante
  private adopted = false; // l'identité vient d'un QR personnel
  private lastMsg = 0;
  private lastTick = 0;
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

  /** Au chargement de la page : QR personnel (#moi=…), ou page rechargée. Sinon, on affiche le formulaire. */
  autoJoin(): void {
    const code = normalizeCode(new URLSearchParams(location.search).get('c') ?? '');
    const seat = /^#moi=([\w-]{8,64})$/.exec(location.hash)?.[1];
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    let last: string | null = null;
    try {
      const l = JSON.parse(localStorage.getItem(LAST_KEY) ?? 'null') as { code: string; t: number } | null;
      if (l && Date.now() - l.t < LAST_MS) last = l.code;
    } catch { /* rien d'utile */ }
    if (seat && code.length === 4) {
      if (seat !== this.pid && last === code) this.swap = { code, pid: seat };
      else this.takeSeat(code, seat);
    } else if (last && (!code || code === last)) this.takeSeat(last, this.pid);
  }

  takeSeat(code: string, pid: string): void {
    this.swap = null;
    this.adopted = pid !== this.pid;
    this.pid = pid;
    localStorage.setItem(PID_KEY, pid);
    this.join(code, this.profile, true);
  }

  /** Revenir au formulaire. */
  leave(): void {
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    localStorage.removeItem(LAST_KEY);
    this.set({ status: 'idle', refused: null, failures: 0 });
    this.closeAll();
  }

  private closeAll(): void {
    const { ctrl, inp } = this;
    this.ctrl = this.inp = undefined; // d'abord : leur fermeture ne doit pas relancer une connexion
    ctrl?.close();
    inp?.close();
  }

  join(code: string, profile: Profile, resume = false): void {
    this.resume = resume;
    this.profile = profile;
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    this.set({ code, status: 'connecting', refused: null, failures: 0 });
    this.ensurePeer();
    if (!this.heartbeat) this.heartbeat = window.setInterval(() => this.flushInput(), 50);
    if (!this.pingTimer) {
      this.pingTimer = window.setInterval(() => this.tick(), 2000);
      const wake = () => { if (document.visibilityState === 'visible') this.checkAlive(); };
      document.addEventListener('visibilitychange', wake);
      window.addEventListener('pageshow', wake);
      window.addEventListener('online', wake);
    }
  }

  private tick(): void {
    const now = Date.now();
    if (now - this.lastTick > 5000) this.lastMsg = now; // la page dormait : on laisse à l'écran le temps de répondre
    this.lastTick = now;
    this.sendCtrl({ t: 'ping', s: performance.now() });
    if (this.snap.status === 'connected' && now - this.lastMsg > 8000) this.reconnect();
  }

  /** Le téléphone se réveille : si l'écran ne répond pas vite, on refait la connexion sans attendre. */
  private checkAlive(): void {
    if (this.snap.status !== 'connected' && this.snap.status !== 'reconnecting') return;
    const asked = Date.now();
    this.sendCtrl({ t: 'ping', s: performance.now() });
    window.setTimeout(() => { if (this.lastMsg < asked && (this.snap.status === 'connected' || this.snap.status === 'reconnecting')) this.reconnect(); }, 1500);
  }

  /** Tout refaire à neuf : après une veille, même la mise en relation peut être morte sans le savoir. */
  private reconnect(): void {
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    this.set({ status: 'reconnecting' });
    this.closeAll();
    this.peer?.destroy();
    this.ensurePeer();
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
    if (!peer || !peer.open || this.snap.status === 'refused' || this.snap.status === 'idle') return;
    this.closeAll();
    const id = peerIdFor(this.snap.code);
    const metadata = { pid: this.pid };
    const ctrl = peer.connect(id, { label: 'ctrl', reliable: true, serialization: 'json', metadata });
    const inp = peer.connect(id, { label: 'input', reliable: false, serialization: 'json', metadata });
    this.ctrl = ctrl;
    this.inp = inp;

    const timeout = window.setTimeout(() => { if (!ctrl.open && this.ctrl === ctrl) { this.closeAll(); if (this.peer === peer) peer.destroy(); this.scheduleRetry(); } }, 7000);
    ctrl.on('open', () => {
      window.clearTimeout(timeout);
      if (this.ctrl !== ctrl) return;
      clearTimeout(this.retryTimer);
      this.retryTimer = undefined;
      this.lastMsg = Date.now();
      ctrl.send({ t: 'hello', ...this.profile, resume: this.resume } satisfies ClientMsg);
      this.set({ status: 'connected', failures: 0 });
    });
    ctrl.on('data', (raw) => { if (this.ctrl === ctrl) this.onMsg(raw as HostMsg); });
    const lost = () => {
      if (this.ctrl !== ctrl || this.snap.status === 'refused' || this.snap.status === 'idle') return;
      this.set({ status: 'reconnecting' });
      this.scheduleRetry();
    };
    ctrl.on('close', lost);
    ctrl.on('error', lost);
  }

  private onMsg(m: HostMsg): void {
    if (!m || typeof m !== 'object') return;
    this.lastMsg = Date.now();
    if (m.t === 'state') this.seated(m.players);
    if (m.t === 'state') this.set({ phase: m.phase, players: m.players, hostPid: m.hostPid, result: m.result, av: m.av ?? null });
    else if (m.t === 'refused') {
      if (m.reason === 'gone') {
        this.leave();
        if (this.adopted) this.pid = getPid(true);
        this.set({ refused: 'gone' });
      } else { this.set({ status: 'refused', refused: m.reason }); this.closeAll(); }
    }
    else if (m.t === 'pong') this.set({ rtt: Math.round(performance.now() - m.s) });
  }

  /** On a bien une place : on retient le salon, et le profil si la place vient d'un QR. */
  private seated(players: PlayerPublic[]): void {
    const me = players.find((p) => p.pid === this.pid);
    if (!me) return;
    if (this.resume) {
      this.resume = this.adopted = false;
      this.profile = { name: me.name, color: me.color, acc: me.acc };
      localStorage.setItem(PROFILE_KEY, JSON.stringify(this.profile));
    }
    localStorage.setItem(LAST_KEY, JSON.stringify({ code: this.snap.code, t: Date.now() }));
  }

  /** Hôte : retirer un joueur déconnecté. */
  kick(pid: string): void { this.sendCtrl({ t: 'kick', pid }); }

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
