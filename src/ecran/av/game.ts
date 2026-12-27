// Action ou Vérité : la règle du jeu, côté écran (qui fait autorité). Aucun score, aucun vote.
// Les cartes écrites par les joueurs ne quittent jamais la mémoire de l'écran, et leur auteur n'est jamais transmis.
import { type Ambiance, type AvCommand, type AvConfig, type AvPublic, type CardKind, AMBIANCES, AV_MAX_CARDS, AV_TEXT_MAX } from '../../shared/protocol';
import bank from './cartes.json';

interface Card { text: string; by: string | null }
interface Seat { pid: string; name: string; connected: boolean }
type Decks = Record<CardKind, Card[]>;

export const SPIN_MS = 4200;
const USED_KEY = 'bp-av-used';
const KINDS: CardKind[] = ['verite', 'action'];

const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
const int = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : 0);

/** Une configuration venue du réseau, remise d'aplomb. null : injouable. */
export function cleanConfig(c: unknown): AvConfig | null {
  if (!c || typeof c !== 'object') return null;
  const o = c as Partial<AvConfig>;
  const amb = AMBIANCES.map((a) => a.id).filter((id) => Array.isArray(o.ambiances) && o.ambiances.includes(id));
  const cfg: AvConfig = { mode: o.mode === 'auto' ? 'auto' : 'perso', verite: int(o.verite, AV_MAX_CARDS), action: int(o.action, AV_MAX_CARDS), ambiances: amb };
  if (cfg.mode === 'auto' ? !amb.length : cfg.verite + cfg.action === 0) return null;
  return cfg;
}

export class AvGame {
  state: AvPublic;
  private decks: Decks = { verite: [], action: [] };
  private played = new Set<string>();   // déjà passés dans ce tour de table
  private lastPid: string | null = null;
  private timer = 0;
  private seen = new Set<string>();     // cartes du jeu vues dans cette partie
  private used = new Set<string>();     // cartes du jeu déjà vues, même lors d'une partie précédente

  constructor(readonly cfg: AvConfig, private seats: () => Seat[], private changed: () => void) {
    this.state = { cfg, step: 'write', seq: 0, current: null, kind: null, card: null, written: {}, avail: { verite: false, action: false }, left: null };
    if (cfg.mode === 'auto') {
      try { this.used = new Set(JSON.parse(localStorage.getItem(USED_KEY) ?? '[]') as string[]); } catch { /* liste abîmée : on repart de zéro */ }
    }
  }

  /** À appeler une fois la partie enregistrée : avec les cartes du jeu, la roue part tout de suite. */
  begin(): void { if (this.cfg.mode === 'auto') this.spin(); }

  destroy(): void { clearTimeout(this.timer); }

  private set(patch: Partial<AvPublic>): void {
    this.state = { ...this.state, ...patch, seq: this.state.seq + 1, left: this.cfg.mode === 'perso' ? { verite: this.decks.verite.length, action: this.decks.action.length } : null };
    this.changed();
  }

  command(pid: string, isHost: boolean, m: AvCommand): void {
    const s = this.state, mine = s.current === pid;
    if (m.a === 'write') return this.write(pid, m.kind, m.text);
    if (m.seq !== s.seq) return; // appui en retard ou en double (l'hôte et le joueur en même temps)
    switch (m.a) {
      case 'go': if (isHost && s.step === 'write') this.spin(); break;
      case 'pick': if (mine && s.step === 'choose' && KINDS.includes(m.kind) && s.avail[m.kind]) this.draw(m.kind); break;
      case 'other': if ((mine || isHost) && s.step === 'card' && s.kind) { if (s.avail[s.kind]) this.draw(s.kind); else this.spin(); } break;
      case 'next': if (s.step === 'card' ? mine || isHost : s.step === 'choose' && isHost) this.spin(); break;
      case 'stop': if (isHost && s.step !== 'end') this.end(); break;
    }
  }

  private write(pid: string, kind: CardKind, raw: unknown): void {
    const s = this.state;
    if (this.cfg.mode !== 'perso' || s.step === 'end' || !KINDS.includes(kind) || typeof raw !== 'string') return;
    const text = raw.replace(/\s+/g, ' ').trim().slice(0, AV_TEXT_MAX);
    if (!text) return;
    const w = s.written[pid] ?? { verite: 0, action: 0 };
    if (s.step === 'write' && w[kind] >= this.cfg[kind]) return;
    if (w[kind] >= 40) return;
    this.decks[kind].push({ text, by: pid });
    // seq ne bouge pas : écrire une carte ne doit pas annuler l'appui de quelqu'un d'autre
    this.state = {
      ...s, written: { ...s.written, [pid]: { ...w, [kind]: w[kind] + 1 } }, avail: s.current ? this.availFor(s.current) : s.avail,
      left: { verite: this.decks.verite.length, action: this.decks.action.length },
    };
    this.changed();
  }

  /** Quelqu'un ne tombe jamais sur une carte qu'il a écrite. */
  private availFor(pid: string): Record<CardKind, boolean> {
    if (this.cfg.mode === 'auto') return { verite: true, action: true };
    return { verite: this.decks.verite.some((c) => c.by !== pid), action: this.decks.action.some((c) => c.by !== pid) };
  }

  private spin(): void {
    clearTimeout(this.timer);
    const able = this.seats().filter((p) => { const a = this.availFor(p.pid); return p.connected && (a.verite || a.action); });
    if (!able.length) return this.end();
    // tout le monde passe une fois avant que quelqu'un repasse, et jamais deux fois de suite
    let pool = able.filter((p) => !this.played.has(p.pid));
    if (!pool.length) { this.played.clear(); pool = able; }
    if (pool.length > 1) pool = pool.filter((p) => p.pid !== this.lastPid);
    const next = pick(pool);
    this.played.add(next.pid);
    this.lastPid = next.pid;
    this.set({ step: 'spin', current: next.pid, kind: null, card: null, avail: this.availFor(next.pid) });
    this.timer = window.setTimeout(() => this.set({ step: 'choose' }), SPIN_MS);
  }

  private draw(kind: CardKind): void {
    const pid = this.state.current!;
    const text = this.cfg.mode === 'auto' ? this.generate(kind, pid) : this.take(kind, pid);
    this.set({ step: 'card', kind, card: text, avail: this.availFor(pid) });
  }

  private take(kind: CardKind, pid: string): string {
    const c = pick(this.decks[kind].filter((x) => x.by !== pid));
    this.decks[kind].splice(this.decks[kind].indexOf(c), 1);
    return c.text;
  }

  private generate(kind: CardKind, pid: string): string {
    const others = this.seats().filter((p) => p.pid !== pid && p.connected);
    const all = this.cfg.ambiances.flatMap((a: Ambiance) => bank[a][kind]).filter((t) => others.length || !t.includes('{j}'));
    let fresh = all.filter((t) => !this.used.has(t) && !this.seen.has(t));
    if (!fresh.length) {
      // tout a été vu : on remélange, en gardant pour la fin ce qui est déjà sorti ce soir
      all.forEach((t) => this.used.delete(t));
      fresh = all.filter((t) => !this.seen.has(t));
      if (!fresh.length) { this.seen.clear(); fresh = all; }
    }
    const t = pick(fresh);
    this.seen.add(t);
    this.used.add(t);
    localStorage.setItem(USED_KEY, JSON.stringify([...this.used]));
    return others.length ? t.replaceAll('{j}', pick(others).name) : t;
  }

  private end(): void {
    clearTimeout(this.timer);
    this.decks = { verite: [], action: [] };
    this.set({ step: 'end', current: null, kind: null, card: null });
  }
}
