// Action ou Vérité : la règle du jeu, côté écran (qui fait autorité). Aucun score, aucun vote.
// Les cartes écrites par les joueurs ne quittent jamais la mémoire de l'écran, et leur auteur n'est jamais transmis.
import { type Ambiance, type AvCommand, type AvConfig, type AvPublic, type AvKind, type CardKind, type SpecialKind, AMBIANCES, AV_MAX_CARDS, AV_SKIPS, LEVELS, AV_TEXT_MAX, canNext, canSkip, isVote } from '../../shared/protocol';
import bank from './cartes.json';
import specials from './speciales.json';
import { cardSeconds } from './duree';

interface Card { text: string; by: string | null; skips: number }
interface Seat { pid: string; name: string; connected: boolean }
type Decks = Record<CardKind, Card[]>;

export const SPIN_MS = 4200;
const ANNOUNCE_MS = { qui: 2600, prefere: 2600, duo: 3400, duel: 3400, equipe: 5500 };
const USED_KEY = 'bp-av-used';
const KINDS: CardKind[] = ['verite', 'action'];

const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
const int = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : 0);

/** Une configuration venue du réseau, remise d'aplomb. null : injouable. */
export function cleanConfig(c: unknown): AvConfig | null {
  if (!c || typeof c !== 'object') return null;
  const o = c as Partial<AvConfig>;
  const amb = AMBIANCES.map((a) => a.id).filter((id) => Array.isArray(o.ambiances) && o.ambiances.includes(id));
  const cfg: AvConfig = { mode: o.mode === 'auto' ? 'auto' : 'perso', verite: int(o.verite, AV_MAX_CARDS), action: int(o.action, AV_MAX_CARDS), ambiances: amb, level: LEVELS.find((l) => l.id === o.level)?.id ?? 'mix', special: o.special === true };
  if (cfg.mode === 'perso' && cfg.verite + cfg.action === 0) return null;
  if ((cfg.mode === 'auto' || cfg.special) && !amb.length) return null;
  return cfg;
}

const shuffle = <T,>(a: T[]): T[] => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
};
/** Un tour spécial tous les 3 à 8 tours. */
const gap = () => 3 + Math.floor(Math.random() * 6);
const NO_SPECIAL = { sides: [], among: [], voted: [], tally: null, camps: null, lost: null, timer: null };

export class AvGame {
  state: AvPublic;
  private decks: Decks = { verite: [], action: [] };
  private played = new Set<string>();   // déjà passés dans ce tour de table
  private lastPid: string | null = null;
  private drawn: Card | null = null;      // carte de joueur en cours
  private skipped = new Set<Card>();     // déjà refusées pendant ce tour
  private timer = 0;
  private clock = 0;                     // chrono de la carte
  private until = gap();                 // tours avant le prochain tour spécial
  private lastSpecial: SpecialKind | null = null;
  private duos = new Map<string, number>(); // participations aux duos, pour que tout le monde y passe
  private votes = new Map<string, string>(); // ne quitte jamais l'écran
  private turnCards = new Set<string>(); // cartes du jeu déjà sorties pendant ce tour
  private seen = new Set<string>();     // cartes du jeu vues dans cette partie
  private used = new Set<string>();     // cartes du jeu déjà vues, même lors d'une partie précédente

  constructor(readonly cfg: AvConfig, private seats: () => Seat[], private changed: () => void) {
    this.state = { cfg, step: 'write', seq: 0, current: null, kind: null, card: null, written: {}, skips: AV_SKIPS, avail: { verite: false, action: false }, left: null, ...NO_SPECIAL };
    if (cfg.mode === 'auto' || cfg.special) {
      try { this.used = new Set(JSON.parse(localStorage.getItem(USED_KEY) ?? '[]') as string[]); } catch { /* liste abîmée : on repart de zéro */ }
    }
  }

  /** À appeler une fois la partie enregistrée : avec les cartes du jeu, la roue part tout de suite. */
  begin(): void { if (this.cfg.mode === 'auto') this.spin(); }

  destroy(): void { clearTimeout(this.timer); clearTimeout(this.clock); }

  /** Sans toucher à seq : ne doit pas annuler l'appui de quelqu'un d'autre. */
  private soft(patch: Partial<AvPublic>): void { this.state = { ...this.state, ...patch }; this.changed(); }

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
      case 'pick': if (mine && s.step === 'choose' && KINDS.includes(m.kind) && s.avail[m.kind]) { this.turnCards.clear(); this.draw(m.kind); } break;
      case 'skip':
        if (!s.kind || s.skips <= 0 || !canSkip(s, pid, isHost)) return;
        if (s.step === 'gage') this.showGage(s.lost!, s.skips - 1);
        else if (s.step === 'card') { if (s.kind === 'verite' || s.kind === 'action') this.skip(s.kind); else this.drawSpecial(s.kind, s.skips - 1); }
        break;
      case 'next':
        // une carte à voter se termine par « reveal »
        if (s.step === 'choose' || s.step === 'result' ? isHost : (s.step === 'gage' || (s.step === 'card' && !isVote(s.kind))) && canNext(s, pid, isHost)) this.spin();
        break;
      case 'vote': this.vote(pid, m.v); break;
      case 'reveal': if (isHost) this.reveal(); break;
      case 'win': if (isHost && s.step === 'card' && (s.kind === 'duel' || s.kind === 'equipe') && (m.side === 0 || m.side === 1)) this.showGage(1 - m.side, s.skips); break;
      case 'timer': if (s.timer && canNext(s, pid, isHost)) this.toggleTimer(); break;
      case 'stop': if (isHost && s.step !== 'end') this.end(); break;
    }
  }

  /** Joueur retiré par l'hôte : si le tour dépendait de lui, on passe au suivant. */
  left(pid: string): void {
    const s = this.state;
    if (s.step !== 'write' && s.step !== 'end' && (s.current === pid || ((s.kind === 'duo' || s.kind === 'duel') && s.sides.flat().includes(pid)))) this.spin();
  }

  private write(pid: string, kind: CardKind, raw: unknown): void {
    const s = this.state;
    if (this.cfg.mode !== 'perso' || s.step === 'end' || !KINDS.includes(kind) || typeof raw !== 'string') return;
    const text = raw.replace(/\s+/g, ' ').trim().slice(0, AV_TEXT_MAX);
    if (!text) return;
    const w = s.written[pid] ?? { verite: 0, action: 0 };
    if (s.step === 'write' && w[kind] >= this.cfg[kind]) return;
    if (w[kind] >= 40) return;
    this.decks[kind].push({ text, by: pid, skips: 0 });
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
    const has = (k: CardKind) => this.decks[k].some((c) => c.by !== pid && !this.skipped.has(c));
    return { verite: has('verite'), action: has('action') };
  }

  /** Une autre carte du même type ; à défaut de l'autre type ; sinon on passe au suivant. */
  private skip(kind: CardKind): void {
    const c = this.drawn, pid = this.state.current!;
    if (c) {
      this.skipped.add(c);
      // elle retourne dans le paquet : ce qui est impossible pour l'un ne l'est pas pour l'autre. Refusée deux fois, elle sort du jeu.
      if (++c.skips < 2) this.decks[kind].push(c);
      this.drawn = null;
    }
    const a = this.availFor(pid), other: CardKind = kind === 'verite' ? 'action' : 'verite';
    const next = a[kind] ? kind : a[other] ? other : null;
    if (!next) return this.spin();
    this.draw(next, this.state.skips - 1);
  }

  private vote(pid: string, v: unknown): void {
    const s = this.state;
    if (s.step !== 'card' || !isVote(s.kind) || typeof v !== 'string' || !(s.kind === 'qui' ? s.among : ['0', '1']).includes(v)) return;
    this.votes.set(pid, v);
    this.soft({ voted: [...this.votes.keys()] });
    if (this.seats().every((p) => !p.connected || this.votes.has(p.pid))) this.reveal();
  }

  private reveal(): void {
    const s = this.state;
    if (s.step !== 'card' || !isVote(s.kind)) return;
    const all = [...this.votes];
    if (s.kind === 'qui') {
      const tally: Record<string, number> = {};
      for (const [, v] of all) tally[v] = (tally[v] ?? 0) + 1;
      this.set({ step: 'result', tally });
    } else this.set({ step: 'result', camps: ['0', '1'].map((c) => all.filter(([, v]) => v === c).map(([p]) => p)) });
  }

  private toggleTimer(): void {
    clearTimeout(this.clock);
    const t = this.state.timer!;
    if (t.run) return this.soft({ timer: { ...t, run: false } });
    this.soft({ timer: { ...t, run: true, done: false } });
    this.clock = window.setTimeout(() => { if (this.state.timer?.run) this.soft({ timer: { ...t, run: false, done: true } }); }, t.secs * 1000);
  }

  private timerFor(kind: AvKind, text: string) {
    clearTimeout(this.clock);
    const secs = kind === 'verite' || isVote(kind) ? null : cardSeconds(text);
    return secs ? { secs, run: false, done: false } : null;
  }

  /** Le tour spécial s'annonce après la roue : qui joue, puis la carte. */
  private startSpecial(on: Seat[]): void {
    const can = (['qui', 'prefere', 'duo', 'duel', 'equipe'] as const).filter((k) => k !== this.lastSpecial && on.length >= (k === 'qui' ? 3 : k === 'equipe' ? 4 : 2));
    const kind = pick(can);
    this.lastSpecial = kind;
    this.until = gap();
    this.turnCards.clear();
    let sides: string[][] = [];
    const mix = shuffle(on).map((p) => p.pid);
    if (kind === 'equipe') { const half = Math.ceil(mix.length / 2); sides = [mix.slice(0, half), mix.slice(half)]; }
    if (kind === 'duo' || kind === 'duel') {
      const n = (p: string) => this.duos.get(p) ?? 0;
      sides = mix.sort((a, b) => n(a) - n(b)).slice(0, 2).map((p) => { this.duos.set(p, n(p) + 1); return [p]; });
    }
    this.set({ ...NO_SPECIAL, step: 'spin', current: null, kind, card: null, skips: AV_SKIPS, avail: { verite: false, action: false }, sides });
    this.timer = window.setTimeout(() => {
      this.set({ step: 'announce' });
      this.timer = window.setTimeout(() => this.drawSpecial(kind, AV_SKIPS), ANNOUNCE_MS[kind]);
    }, SPIN_MS);
  }

  private drawSpecial(kind: SpecialKind, skips: number): void {
    this.votes.clear();
    const card = this.fromBank((a, ose) => specials[a][ose ? `${kind}_ose` as const : kind]);
    this.set({ step: 'card', card, skips, voted: [], among: kind === 'qui' ? this.seats().filter((p) => p.connected).map((p) => p.pid) : [], timer: this.timerFor(kind, card) });
  }

  private showGage(lost: number, skips: number): void {
    const card = this.fromBank((a, ose) => specials[a][ose ? 'gage_ose' : 'gage']);
    this.set({ step: 'gage', card, lost, skips, timer: this.timerFor('action', card) });
  }

  private spin(): void {
    clearTimeout(this.timer);
    clearTimeout(this.clock);
    this.skipped.clear();
    this.drawn = null;
    const able = this.seats().filter((p) => { const a = this.availFor(p.pid); return p.connected && (a.verite || a.action); });
    if (!able.length) return this.end();
    const on = this.seats().filter((p) => p.connected);
    if (this.cfg.special && --this.until <= 0 && on.length >= 2) return this.startSpecial(on);
    // tout le monde passe une fois avant que quelqu'un repasse, et jamais deux fois de suite
    let pool = able.filter((p) => !this.played.has(p.pid));
    if (!pool.length) { this.played.clear(); pool = able; }
    if (pool.length > 1) pool = pool.filter((p) => p.pid !== this.lastPid);
    const next = pick(pool);
    this.played.add(next.pid);
    this.lastPid = next.pid;
    this.set({ ...NO_SPECIAL, step: 'spin', current: next.pid, kind: null, card: null, skips: AV_SKIPS, avail: this.availFor(next.pid) });
    this.timer = window.setTimeout(() => this.set({ step: 'choose' }), SPIN_MS);
  }

  private draw(kind: CardKind, skips = AV_SKIPS): void {
    const pid = this.state.current!;
    const text = this.cfg.mode === 'auto' ? this.generate(kind, pid) : this.take(kind, pid);
    this.set({ step: 'card', kind, card: text, skips, avail: this.availFor(pid), timer: this.timerFor(kind, text) });
  }

  private take(kind: CardKind, pid: string): string {
    const c = pick(this.decks[kind].filter((x) => x.by !== pid && !this.skipped.has(x)));
    this.decks[kind].splice(this.decks[kind].indexOf(c), 1);
    this.drawn = c;
    return c.text;
  }

  private generate(kind: CardKind, pid: string): string {
    const others = this.seats().filter((p) => p.pid !== pid && p.connected);
    const t = this.fromBank((a, ose) => bank[a][ose ? `${kind}_ose` as const : kind], (x) => others.length > 0 || !x.includes('{j}'));
    if (!others.length) return t;
    // « de Élias » → « d'Élias », « que Inès » → « qu'Inès »
    const name = pick(others).name, vowel = /^[aeiouyàâäéèêëîïôöùûüœæ]/i.test(name);
    return (vowel ? t.replace(/\b([dq]u?)e \{j\}/gi, "$1'{j}") : t).replaceAll('{j}', name);
  }

  /** Une carte du jeu, jamais deux fois dans la partie tant qu'il en reste d'autres. */
  private fromBank(list: (a: Ambiance, ose: boolean) => string[], keep: (t: string) => boolean = () => true): string {
    const lv = this.cfg.level;
    const pool = this.cfg.ambiances.flatMap((a) => [...(lv === 'ose' ? [] : list(a, false)), ...(lv === 'soft' ? [] : list(a, true))]).filter(keep);
    // même quand on remélange, un skip ne redonne pas une carte de ce tour
    const rest = pool.filter((t) => !this.turnCards.has(t)), all = rest.length ? rest : pool;
    let fresh = all.filter((t) => !this.used.has(t) && !this.seen.has(t));
    if (!fresh.length) {
      // tout a été vu : on remélange, en gardant pour la fin ce qui est déjà sorti ce soir
      all.forEach((t) => this.used.delete(t));
      fresh = all.filter((t) => !this.seen.has(t));
      if (!fresh.length) {
        pool.forEach((t) => this.seen.delete(t));
        fresh = all;
      }
    }
    const t = pick(fresh);
    this.seen.add(t);
    this.turnCards.add(t);
    this.used.add(t);
    localStorage.setItem(USED_KEY, JSON.stringify([...this.used]));
    return t;
  }

  private end(): void {
    clearTimeout(this.timer);
    clearTimeout(this.clock);
    this.votes.clear();
    this.decks = { verite: [], action: [] };
    this.set({ ...NO_SPECIAL, step: 'end', current: null, kind: null, card: null });
  }
}
