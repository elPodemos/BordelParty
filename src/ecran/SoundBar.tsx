// Le son ne peut démarrer qu'après un clic (règle des navigateurs) : ce bouton le rappelle.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { audio } from './audio/engine';
import { SPEAKERS, type Speaker, voice } from './audio/voice';
import { motion } from './motion';
import { quality } from './game/lighting';

const snapAudio = () => `${audio.unlocked}|${audio.muted}|${JSON.stringify(audio.vol)}`;

const SLIDERS = [
  { k: 'master', label: 'Général' },
  { k: 'music', label: 'Musique' },
  { k: 'sfx', label: 'Bruitages' },
  { k: 'voice', label: 'Voix' },
] as const;
const snapVoice = () => `${voice.enabled}|${voice.speaker}`;

export function SoundBar() {
  useSyncExternalStore(audio.subscribe, snapAudio);
  useSyncExternalStore(voice.subscribe, snapVoice);
  const [open, setOpen] = useState(false);
  const [calm, setCalm] = useState(motion.calm);
  const [high, setHigh] = useState(quality.high);

  useEffect(() => {
    const unlock = () => audio.unlock();
    const key = (e: KeyboardEvent) => {
      audio.unlock();
      if (e.key === 'm' || e.key === 'M') audio.toggleMute();
      if (e.key === 'v' || e.key === 'V') voice.toggle();
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', key); };
  }, []);

  if (!audio.unlocked) {
    return (
      <button type="button" className="soundbar unlock" onClick={() => audio.unlock()}>
        <span aria-hidden="true">🔊</span> Clique ici pour activer le son
      </button>
    );
  }
  return (
    <div className="soundbar" role="group" aria-label="Son">
      <button type="button" className={audio.muted ? 'off' : ''} aria-pressed={!audio.muted} onClick={() => audio.toggleMute()} title="Touche M">
        Son {audio.muted ? 'coupé' : 'actif'}
      </button>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>Volume</button>
      {open && (
        <div className="volume-panel">
          {SLIDERS.map(({ k, label }) => (
            <label key={k}>
              <span>{label}</span>
              <input type="range" min={0} max={100} value={Math.round(audio.vol[k] * 100)}
                onChange={(e) => audio.setVolume(k, Number(e.target.value) / 100)} />
              <span className="vol-n">{Math.round(audio.vol[k] * 100)}</span>
            </label>
          ))}
            <label className="voice-pick">
              <span>Commentateur</span>
              <select value={voice.speaker} onChange={(e) => voice.choose(e.target.value as Speaker)}>
                {SPEAKERS.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
              </select>
            </label>
          <label className="voice-pick">
            <span>Effets</span>
            <button type="button" onClick={() => { quality.set(!high); setHigh(!high); }}>
              {high ? 'Élevés (lueurs, contours)' : 'Légers (PC lent)'}
            </button>
          </label>
          <label className="voice-pick">
            <span>Animations</span>
            <button type="button" onClick={() => { motion.set(!calm); setCalm(!calm); }}>{calm ? 'Coupées' : 'Actives'}</button>
          </label>
        </div>
      )}
      <button type="button" className={voice.enabled ? '' : 'off'} aria-pressed={voice.enabled} onClick={() => voice.toggle()} title="Touche V">
        Voix {voice.enabled ? 'active' : 'coupée'}
      </button>
    </div>
  );
}
