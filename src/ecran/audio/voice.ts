// La voix du commentateur : synthèse vocale du navigateur, en français.
// Gratuit et hors ligne ; la voix dépend du système (Windows, Chrome, Android TV…).
import { audio } from './engine';

class Commentator {
  private voice: SpeechSynthesisVoice | null = null;
  private queue = 0;
  enabled = localStorage.getItem('bp-voice') !== '0';
  private listeners = new Set<() => void>();

  /** Les voix françaises disponibles, de la plus naturelle à la plus robotique. */
  voices: SpeechSynthesisVoice[] = [];

  constructor() {
    if (!('speechSynthesis' in window)) return;
    const pick = () => {
      this.voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('fr'))
        .sort((a, b) => score(b) - score(a));
      const saved = localStorage.getItem('bp-voice-name');
      this.voice = this.voices.find((v) => v.name === saved) ?? this.voices[0] ?? null;
      this.listeners.forEach((fn) => fn());
    };
    pick();
    speechSynthesis.addEventListener?.('voiceschanged', pick);
  }

  get voiceName(): string { return this.voice?.name ?? ''; }
  /** Vrai si la voix choisie est une voix neuronale (Edge « Natural », Google). */
  get natural(): boolean { return !!this.voice && score(this.voice) >= 50; }

  choose(name: string): void {
    this.voice = this.voices.find((v) => v.name === name) ?? this.voice;
    localStorage.setItem('bp-voice-name', this.voice?.name ?? '');
    this.listeners.forEach((fn) => fn());
    this.say('Bienvenue dans la Fosse. Je serai votre commentateur ce soir.', true);
  }

  get available(): boolean { return 'speechSynthesis' in window; }

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };

  toggle(): void {
    this.enabled = !this.enabled;
    localStorage.setItem('bp-voice', this.enabled ? '1' : '0');
    if (!this.enabled) this.stop();
    this.listeners.forEach((fn) => fn());
  }

  /** urgent : coupe ce qui est en cours (annonces importantes). */
  say(text: string, urgent = false): void {
    if (!this.available || !this.enabled || !audio.unlocked || audio.muted) return;
    if (urgent) this.stop();
    else if (this.queue >= 2) return; // trop de morts d'un coup : on ne prend pas de retard
    const u = new SpeechSynthesisUtterance(text.replace(/[^\p{L}\p{N}\s.,!?'’:;-]/gu, ' '));
    u.lang = 'fr-FR';
    if (this.voice) u.voice = this.voice;
    // les voix neuronales sont meilleures sans retouche ; les autres un peu plus vives
    u.rate = this.natural ? 1.08 : 1.12;
    u.pitch = 1;
    u.volume = Math.min(1, audio.vol.voice * audio.vol.master * 1.6);
    this.queue++;
    audio.ducking(true);
    const done = () => {
      this.queue = Math.max(0, this.queue - 1);
      if (this.queue === 0) audio.ducking(false);
    };
    u.onend = done;
    u.onerror = done;
    speechSynthesis.speak(u);
  }

  stop(): void {
    if (!this.available) return;
    speechSynthesis.cancel();
    this.queue = 0;
    audio.ducking(false);
  }
}

/** Plus c'est haut, plus la voix est naturelle. */
function score(v: SpeechSynthesisVoice): number {
  let s = 0;
  if (/natural/i.test(v.name)) s += 100;            // Microsoft Edge : Denise, Henri, Vivienne… (neuronales)
  else if (/online/i.test(v.name)) s += 70;
  else if (/google/i.test(v.name)) s += 50;          // Chrome : correcte
  if (/fr-fr/i.test(v.lang)) s += 10;
  if (/multilingual/i.test(v.name)) s -= 5;
  if (!v.localService) s += 3;
  return s;
}

export const voice = new Commentator();
