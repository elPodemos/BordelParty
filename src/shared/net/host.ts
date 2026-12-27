// L'écran principal fait office de serveur : il garde l'état officiel de la partie.
// Chaque téléphone ouvre deux connexions : « ctrl » (fiable : salon, pause…)
// et « input » (rapide : joystick et boutons, les paquets perdus ne sont pas renvoyés).
import Peer, { type DataConnection } from 'peerjs';
import {
  type AvPublic, type ClientMsg, type HostAction, type HostMsg, type InputMsg, type Phase, type PlayerPublic, type Refusal, type RoundResult,
  MAX_PLAYERS, PLAYER_COLORS, cleanName, isAccessory,
} from '../protocol';
import { PEER_OPTIONS, peerIdFor, randomCode } from './peer';
import { Store } from './store';
import { AvGame, cleanConfig } from '../../ecran/av/game';

export interface HostPlayer extends PlayerPublic {
  joinedAt: number;
  input: { x: number; y: number; b: number; q: number; tap: number }; // tap : appuis reçus depuis la dernière image (un appui très bref n'est pas perdu)
  ctrl?: DataConnection;
  seen: number; // dernier signe de vie
}

export interface HostSnapshot {
  status: 'connecting' | 'ready' | 'offline';
  code: string;
  phase: Phase;
  players: PlayerPublic[];
  hostPid: string | null;
  roundId: number; // change à chaque nouvelle manche
  result: RoundResult | null;
  av: AvPublic | null; // Action ou Vérité en cours
}

const ROOM_KEY = 'bp-room';
const LOBBY_GRACE_MS = 10 * 60_000; // un téléphone déconnecté garde sa place 10 min dans le salon (moins si le salon est plein)
// Un téléphone en veille ne ferme pas sa connexion : c'est son silence qui le trahit (il fait signe toutes les 2 s).
const SILENCE_MS = 8000;

export class HostNet extends Store<HostSnapshot> {
  readonly players = new Map<string, HostPlayer>();
  private avGame?: AvGame;
  private peer?: Peer;
  private watch?: number;
  private removeTimers = new Map<string, number>();

  constructor() {
    super({ status: 'connecting', code: '', phase: 'lobby', players: [], hostPid: null, roundId: 0, result: null, av: null });
  }

  get phase(): Phase { return this.snap.phase; }
  get hostPid(): string | null { return this.snap.hostPid; }
  get roundId(): number { return this.snap.roundId; }

  /** Appelé par le jeu quand un joueur meurt (true) ; remis à false au début de chaque manche. */
  setGhost(pid: string, ghost: boolean): void {
    const p = this.players.get(pid);
    if (!p || p.ghost === ghost) return;
    p.ghost = ghost;
    this.refresh();
  }

  /** Arme en main (null : mains nues). Envoyé seulement quand le texte change. */
  setWeapon(pid: string, weapon: string | null): void {
    const p = this.players.get(pid);
    if (!p || p.weapon === weapon) return;
    p.weapon = weapon;
    this.refresh();
  }

  /** Appelé par le jeu à la fin de la manche. */
  endRound(result: RoundResult): void {
    if (this.phase !== 'playing') return;
    this.set({ phase: 'ended', result });
    this.refresh();
  }

  /** Démarre le salon. Après un rechargement de la page, on réutilise le même code pour que les téléphones se reconnectent seuls. */
  start(): void {
    this.watchSilence();
    const saved = sessionStorage.getItem(ROOM_KEY);
    this.open(saved ?? randomCode(), saved ? 8 : 0);
  }

  /** Ferme le salon (utile si on change de page ou pour les tests). */
  stop(): void {
    clearInterval(this.watch);
    this.peer?.destroy();
    this.peer = undefined;
  }

  private watchSilence(): void {
    let last = Date.now();
    clearInterval(this.watch);
    this.watch = window.setInterval(() => {
      const now = Date.now(), frozen = now - last > 3000;
      last = now;
      for (const [pid, p] of this.players) {
        if (frozen) p.seen = now; // c'est l'écran qui dormait, pas les téléphones
        else if (p.connected && now - p.seen > SILENCE_MS) this.away(pid, p);
      }
    }, 1000);
  }

  private open(code: string, sameCodeRetries: number): void {
    this.set({ code, status: 'connecting' });
    const peer = new Peer(peerIdFor(code), PEER_OPTIONS);
    this.peer = peer;

    peer.on('open', () => {
      sessionStorage.setItem(ROOM_KEY, code);
      this.set({ status: 'ready' });
    });
    peer.on('connection', (conn) => this.onConnection(conn));
    peer.on('disconnected', () => {
      this.set({ status: 'offline' });
      window.setTimeout(() => { if (!peer.destroyed) peer.reconnect(); }, 1000);
    });
    peer.on('error', (err) => {
      if (err.type === 'unavailable-id') {
        // Le serveur garde l'ancien identifiant quelques secondes après un rechargement.
        peer.destroy();
        if (sameCodeRetries > 0) window.setTimeout(() => this.open(code, sameCodeRetries - 1), 1500);
        else this.open(randomCode(), 0);
        return;
      }
      if (err.type === 'peer-unavailable') return;
      console.warn('[hôte] erreur réseau', err.type, err);
      this.set({ status: 'offline' });
      window.setTimeout(() => { if (!peer.destroyed && peer.disconnected) peer.reconnect(); }, 2000);
    });
  }

  private onConnection(conn: DataConnection): void {
    const pid = (conn.metadata as { pid?: unknown } | undefined)?.pid;
    if (typeof pid !== 'string' || pid.length > 64) { conn.close(); return; }

    if (conn.label === 'input') {
      conn.on('data', (raw) => {
        const m = raw as InputMsg;
        const p = this.players.get(pid);
        if (p) this.alive(p);
        if (!p || !m || m.t !== 'i' || typeof m.q !== 'number' || m.q <= p.input.q) return;
        const b = (m.b | 0) & 15;
        p.input = { x: clamp1(m.x), y: clamp1(m.y), b, q: m.q, tap: p.input.tap | (b & ~p.input.b) };
      });
      return;
    }

    conn.on('data', (raw) => this.onCtrl(pid, conn, raw as ClientMsg));
    conn.on('close', () => this.onCtrlClosed(pid, conn));
    conn.on('error', () => this.onCtrlClosed(pid, conn));
  }

  private onCtrl(pid: string, conn: DataConnection, m: ClientMsg): void {
    if (!m || typeof m !== 'object') return;
    const p = this.players.get(pid);
    // une page remplacée par une autre n'a plus la main
    if (m.t !== 'hello' && p?.ctrl !== conn) return;
    if (p && m.t !== 'hello') this.alive(p);
    switch (m.t) {
      case 'hello': {
        let player = p;
        if (!player) {
          if (m.resume) return this.refuse(conn, 'gone');
          // Action ou Vérité : on peut arriver en cours de route
          if (this.phase !== 'lobby' && this.phase !== 'av') return this.refuse(conn, 'locked');
          if (this.players.size >= MAX_PLAYERS && this.phase === 'lobby') this.dropOldest();
          if (this.players.size >= MAX_PLAYERS) return this.refuse(conn, 'full');
          player = {
            pid, name: cleanName(m.name), color: this.freeColor(m.color, pid), acc: isAccessory(m.acc) ? m.acc : 'aucun',
            connected: true, ghost: false, weapon: null, joinedAt: Date.now(), input: { x: 0, y: 0, b: 0, q: -1, tap: 0 }, seen: Date.now(),
          };
          this.players.set(pid, player);
        }
        const t = this.removeTimers.get(pid);
        if (t) { clearTimeout(t); this.removeTimers.delete(pid); }
        if (player.ctrl && player.ctrl !== conn) this.refuse(player.ctrl, 'replaced');
        player.ctrl = conn;
        player.connected = true;
        player.seen = Date.now();
        player.input = { x: 0, y: 0, b: 0, q: -1, tap: 0 }; // nouvelle session : les numéros de séquence repartent de zéro
        this.refresh();
        break;
      }
      case 'profile': {
        if (!p || this.phase !== 'lobby') return;
        p.name = cleanName(m.name);
        if (isAccessory(m.acc)) p.acc = m.acc;
        if (m.color !== p.color && this.isColorFree(m.color, pid)) p.color = m.color;
        this.refresh();
        break;
      }
      case 'host': {
        if (pid !== this.hostPid) return;
        this.hostAction(m.a);
        break;
      }
      case 'kick': {
        const out = this.players.get(m.pid);
        if (pid !== this.hostPid || !out || out.connected || (this.phase !== 'lobby' && this.phase !== 'av')) return;
        this.forget(m.pid);
        this.refresh();
        this.avGame?.left(m.pid);
        break;
      }
      case 'av': {
        if (!p || !m.m) return;
        if (m.m.a === 'start') { if (pid === this.hostPid) this.startAv(m.m.cfg); }
        else if (this.phase === 'av') this.avGame?.command(pid, pid === this.hostPid, m.m);
        break;
      }
      case 'ping':
        this.send(conn, { t: 'pong', s: m.s });
        break;
    }
  }

  private startAv(raw: unknown): void {
    const again = this.phase === 'av' && this.snap.av?.step === 'end';
    const cfg = cleanConfig(raw);
    if (!cfg || !(this.phase === 'lobby' || again) || this.connectedCount() < 2) return;
    this.avGame?.destroy();
    const game = new AvGame(cfg, () => [...this.players.values()], () => { if (this.avGame === game) { this.set({ av: game.state }); this.refresh(); } });
    this.avGame = game;
    this.set({ phase: 'av', av: game.state, result: null });
    this.refresh();
    game.begin();
  }

  hostAction(a: HostAction): void {
    const phase = this.phase;
    if (a === 'start' && (phase === 'lobby' || phase === 'ended') && this.connectedCount() > 0) {
      for (const p of this.players.values()) { p.ghost = false; p.weapon = null; p.input = { x: 0, y: 0, b: 0, q: p.input.q, tap: 0 }; }
      this.set({ phase: 'playing', roundId: this.snap.roundId + 1, result: null });
    }
    else if (a === 'pause' && phase === 'playing') this.set({ phase: 'paused' });
    else if (a === 'resume' && phase === 'paused') this.set({ phase: 'playing' });
    else if (a === 'lobby' && phase !== 'lobby') {
      this.avGame?.destroy();
      this.avGame = undefined;
      this.set({ phase: 'lobby', result: null, av: null });
      for (const p of this.players.values()) { p.ghost = false; p.weapon = null; }
      for (const [pid, pl] of this.players) if (!pl.connected) this.scheduleRemoval(pid);
    } else return;
    this.refresh();
  }

  private onCtrlClosed(pid: string, conn: DataConnection): void {
    const p = this.players.get(pid);
    if (!p || p.ctrl !== conn) return;
    p.ctrl = undefined;
    this.away(pid, p);
  }

  private alive(p: HostPlayer): void {
    p.seen = Date.now();
    if (p.connected || !p.ctrl) return;
    p.connected = true; // il ne faisait que dormir
    const t = this.removeTimers.get(p.pid);
    if (t) { clearTimeout(t); this.removeTimers.delete(p.pid); }
    this.refresh();
  }

  private away(pid: string, p: HostPlayer): void {
    if (!p.connected) return;
    p.connected = false;
    p.input = { x: 0, y: 0, b: 0, q: p.input.q, tap: 0 };
    // En partie, le joueur garde sa place indéfiniment (l'hôte peut mettre en pause pour l'attendre).
    if (this.phase === 'lobby') this.scheduleRemoval(pid);
    this.refresh();
  }

  /** Salon plein : la place du téléphone absent depuis le plus longtemps se libère. */
  private dropOldest(): void {
    const p = [...this.players.values()].filter((x) => !x.connected).sort((a, b) => a.seen - b.seen)[0];
    if (p) this.forget(p.pid);
  }

  private forget(pid: string): void {
    clearTimeout(this.removeTimers.get(pid));
    this.removeTimers.delete(pid);
    this.players.delete(pid);
  }

  private scheduleRemoval(pid: string): void {
    if (this.removeTimers.has(pid)) return;
    this.removeTimers.set(pid, window.setTimeout(() => {
      this.removeTimers.delete(pid);
      const p = this.players.get(pid);
      if (p && !p.connected && this.phase === 'lobby') { this.players.delete(pid); this.refresh(); }
    }, LOBBY_GRACE_MS));
  }

  private refuse(conn: DataConnection, reason: Refusal): void {
    this.send(conn, { t: 'refused', reason });
    window.setTimeout(() => conn.close(), 500);
  }

  private connectedCount(): number {
    let n = 0;
    for (const p of this.players.values()) if (p.connected) n++;
    return n;
  }

  private isColorFree(c: unknown, pid: string): c is number {
    if (typeof c !== 'number' || !Number.isInteger(c) || c < 0 || c >= PLAYER_COLORS.length) return false;
    for (const p of this.players.values()) if (p.pid !== pid && p.color === c) return false;
    return true;
  }

  private freeColor(wanted: unknown, pid: string): number {
    if (this.isColorFree(wanted, pid)) return wanted;
    for (let c = 0; c < PLAYER_COLORS.length; c++) if (this.isColorFree(c, pid)) return c;
    return 0;
  }

  /** Recalcule l'hôte, met à jour l'écran et prévient tous les téléphones. */
  private refresh(): void {
    // l'hôte est le plus ancien encore là : s'il s'absente, un autre prend le relais, et il retrouve son rôle en revenant
    const old = this.snap.hostPid, next = [...this.players.values()].filter((p) => p.connected).sort((a, b) => a.joinedAt - b.joinedAt)[0];
    const hostPid = next ? next.pid : old && this.players.has(old) ? old : null;
    const players = [...this.players.values()]
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map(({ pid, name, color, acc, connected, ghost, weapon }) => ({ pid, name, color, acc, connected, ghost, weapon }));
    this.set({ players, hostPid });
    const msg: HostMsg = { t: 'state', phase: this.snap.phase, players, hostPid, result: this.snap.result, av: this.snap.av };
    for (const p of this.players.values()) if (p.ctrl) this.send(p.ctrl, msg);
  }

  private send(conn: DataConnection, msg: HostMsg): void {
    try { if (conn.open) conn.send(msg); } catch (e) { console.warn('[hôte] envoi impossible', e); }
  }
}

function clamp1(v: unknown): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : 0;
  return Math.max(-1, Math.min(1, n));
}
