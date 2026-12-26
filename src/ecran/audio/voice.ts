// La voix du commentateur : synthèse vocale du navigateur, en français.
// Gratuit et hors ligne ; la voix dépend du système (Windows, Chrome, Android TV…).
import { audio } from './engine';

class Commentator {
  private voice: SpeechSynthesisVoice | null = null;
  private queue = 0;
  enabled = localStorage.getItem('bp-voice') !== '0';
  private listeners = new Set<() => void>();

  constructor() {
    if (!('speechSynthesis' in window)) return;
    const pick = () => {
      const fr = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('fr'));
      // les voix « en ligne » (Google, Microsoft Natural) sonnent bien mieux
      this.voice = fr.find((v) => /natural|online|google/i.test(v.name) && /fr-fr/i.test(v.lang))
        ?? fr.find((v) => /fr-fr/i.test(v.lang)) ?? fr[0] ?? null;
    };
    pick();
    speechSynthesis.addEventListener?.('voiceschanged', pick);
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
    u.rate = 1.12;
    u.pitch = 0.92;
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

export const voice = new Commentator();
