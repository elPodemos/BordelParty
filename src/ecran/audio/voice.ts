// Le commentateur et les cris des personnages : des voix neuronales enregistrées à l'avance
// (outils/voix/generer.py), donc identiques sur tous les PC et sans délai.
import { audio } from './engine';
import names from './prenoms.json';
import data from './repliques.json';

export type Cry = keyof typeof data.cris;
export type Speaker = 'h' | 'f';
export const SPEAKERS: { id: Speaker; label: string }[] = [{ id: 'h', label: 'Homme' }, { id: 'f', label: 'Femme' }];

const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
const known = new Set(names.map(slug));
/** Le prénom s'il est enregistré (accents et chiffres ignorés), sinon la couleur du joueur : « Le rouge ! ». */
export function nameClip(name: string, color: number): string {
  const s = slug(name);
  return known.has(s) ? `nom-${s}` : `couleur-${color}`;
}

const url = (clip: string) => `voix/${clip}.mp3`;

class Commentator {
  enabled = localStorage.getItem('bp-voice') !== '0';
  speaker: Speaker = localStorage.getItem('bp-speaker') === 'f' ? 'f' : 'h';
  private listeners = new Set<() => void>();
  private queue: string[][] = [];
  private stopCurrent: (() => void) | null = null;
  private token = 0;
  private cryAt = new Map<number, number>();
  private lastCry = 0;

  constructor() {
    audio.onUnlock(() => this.preload());
  }

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  private emit(): void { this.listeners.forEach((fn) => fn()); }

  private preload(): void {
    const clips = Object.entries(data.lignes).flatMap(([k, l]) => l.map((_, i) => url(`${this.speaker}/${k}-${i}`)));
    const cries = Object.entries(data.cris).flatMap(([k, l]) => l.flatMap((_, i) => data.couleurs.map((_c, c) => url(`cris/${c}-${k}-${i}`))));
    void audio.preload([...clips, ...cries]);
  }

  /** Charge les prénoms de la manche avant qu'on en ait besoin. */
  prepare(players: { name: string; color: number }[]): void {
    void audio.preload(players.map((p) => url(`${this.speaker}/${nameClip(p.name, p.color)}`)));
  }

  choose(id: Speaker): void {
    this.speaker = id;
    localStorage.setItem('bp-speaker', id);
    this.emit();
    if (audio.unlocked) this.preload();
    this.say(['test-0'], true);
  }

  toggle(): void {
    this.enabled = !this.enabled;
    localStorage.setItem('bp-voice', this.enabled ? '1' : '0');
    if (!this.enabled) this.stop();
    this.emit();
  }

  /** urgent : coupe ce qui est en cours (annonces importantes). */
  say(clips: string[], urgent = false): void {
    if (!this.enabled || !audio.unlocked) return;
    if (urgent) this.stop();
    else if (this.queue.length >= 1) return; // trop de choses d'un coup : on ne prend pas de retard
    this.queue.push(clips.map((c) => url(`${this.speaker}/${c}`)));
    if (!this.stopCurrent) this.next();
  }

  /** Vrai quand rien ne se dit : on peut meubler. */
  get quiet(): boolean { return !this.stopCurrent && !this.queue.length; }

  private next(): void {
    const seq = this.queue.shift();
    if (!seq) { this.stopCurrent = null; audio.ducking(false); return; }
    const token = ++this.token;
    audio.ducking(true);
    this.stopCurrent = audio.speak(seq, () => { if (token === this.token) this.next(); });
  }

  stop(): void {
    this.queue = [];
    this.token++;
    this.stopCurrent?.();
    this.stopCurrent = null;
    audio.ducking(false);
  }

  /** Cri d'un personnage (chaque couleur a sa voix). Renvoie faux s'il se tait : trop tôt, ou trop de bruit. */
  cry(color: number, kind: Cry, pan = 0, force = false): boolean {
    const now = performance.now();
    if (!audio.unlocked) return false;
    if (!force && (now - (this.cryAt.get(color) ?? -1e9) < 1600 || now - this.lastCry < 220)) return false;
    this.cryAt.set(color, now);
    this.lastCry = now;
    const n = data.cris[kind].length;
    audio.clip(url(`cris/${color}-${kind}-${Math.floor(Math.random() * n)}`), pan, 0.75, 1.12 + Math.random() * 0.1);
    return true;
  }
}

export const voice = new Commentator();
