// Le son ne peut démarrer qu'après un clic (règle des navigateurs) : ce bouton le rappelle.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { audio } from './audio/engine';
import { voice } from './audio/voice';

const snapAudio = () => `${audio.unlocked}|${audio.muted}|${JSON.stringify(audio.vol)}`;

const SLIDERS = [
  { k: 'master', label: 'Général' },
  { k: 'music', label: 'Musique' },
  { k: 'sfx', label: 'Bruitages' },
  { k: 'voice', label: 'Voix' },
] as const;
const snapVoice = () => voice.enabled;

export function SoundBar() {
  useSyncExternalStore(audio.subscribe, snapAudio);
  useSyncExternalStore(voice.subscribe, snapVoice);
  const [open, setOpen] = useState(false);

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
        </div>
      )}
      {voice.available && (
        <button type="button" className={voice.enabled ? '' : 'off'} aria-pressed={voice.enabled} onClick={() => voice.toggle()} title="Touche V">
          Voix {voice.enabled ? 'active' : 'coupée'}
        </button>
      )}
    </div>
  );
}
