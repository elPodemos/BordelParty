"""Génère les voix du jeu (commentateur, prénoms, cris) avec Supertonic 3, en local et gratuitement.

    python -m venv .venv && .venv/Scripts/pip install supertonic soundfile numpy
    .venv/Scripts/python outils/voix/generer.py            # seulement ce qui manque
    .venv/Scripts/python outils/voix/generer.py --part 0/3 # un tiers du travail (à lancer en parallèle)

Textes : src/ecran/audio/repliques.json. Prénoms : src/ecran/audio/prenoms.json (ajoutez-y un pseudo, relancez).
Après avoir modifié un texte, supprimez le fichier .mp3 correspondant avant de relancer. Il faut ffmpeg.
"""
import json, re, subprocess, sys, tempfile, unicodedata
from pathlib import Path
import numpy as np
import soundfile as sf
from supertonic import TTS

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'public' / 'voix'
COMMENTATEURS = {'h': 'M1', 'f': 'F2'}  # les plus expressives (mesuré), au choix dans le menu Volume
JOUEURS = ['M3', 'F1', 'M2', 'F3', 'M4', 'F4', 'M5', 'F5']  # une voix par couleur de joueur

# micro de speaker : on enlève le grave inutile, on compresse, un peu de brillance et l'écho de l'arène
MICRO = 'highpass=f=90,acompressor=threshold=-20dB:ratio=4:attack=4:release=90:makeup=4,equalizer=f=3200:t=q:w=1:g=3,aecho=0.9:0.5:55|95:0.10|0.06,alimiter=limit=0.9'
CRI = 'highpass=f=120,acompressor=threshold=-20dB:ratio=5:attack=2:release=60:makeup=5,alimiter=limit=0.9'


def slug(s: str) -> str:
    s = unicodedata.normalize('NFD', s.lower())
    return re.sub(r'[^a-z]', '', ''.join(c for c in s if not unicodedata.combining(c)))


def jobs():
    d = json.loads((ROOT / 'src/ecran/audio/repliques.json').read_text('utf8'))
    names = json.loads((ROOT / 'src/ecran/audio/prenoms.json').read_text('utf8'))
    for c, v in COMMENTATEURS.items():
        for k, lines in d['lignes'].items():
            for i, t in enumerate(lines): yield f'{c}/{k}-{i}', t, v, 14, 1.08, MICRO
        for i, t in enumerate(d['couleurs']): yield f'{c}/couleur-{i}', t, v, 14, 1.05, MICRO
        for n in names: yield f'{c}/nom-{slug(n)}', f'{n} !', v, 10, 1.05, MICRO
    for j, v in enumerate(JOUEURS):
        for k, lines in d['cris'].items():
            for i, t in enumerate(lines): yield f'cris/{j}-{k}-{i}', t, v, 10, 1.15, CRI


def trim(w, sr):
    """Coupe les silences du début et de la fin."""
    n = sr // 100
    e = np.array([np.sqrt((w[i:i + n] ** 2).mean()) for i in range(0, len(w) - n, n)])
    on = np.where(e > max(e.max() * 0.03, 0.002))[0]
    if not len(on): return w
    a, b = max(0, (on[0] - 2) * n), min(len(w), (on[-1] + 6) * n)
    w = w[a:b].copy()
    f = min(len(w), sr // 50)
    w[-f:] *= np.linspace(1, 0, f)
    return w


def main():
    part, of = map(int, sys.argv[sys.argv.index('--part') + 1].split('/')) if '--part' in sys.argv else (0, 1)
    todo = [j for i, j in enumerate(j for j in jobs() if not (OUT / f'{j[0]}.mp3').exists()) if i % of == part]
    print(len(todo), 'fichiers à générer')
    if not todo: return
    tts = TTS(auto_download=True, intra_op_num_threads=4)
    styles = {}
    for path, text, v, steps, speed, chain in todo:
        st = styles.setdefault(v, tts.get_voice_style(voice_name=v))
        w, _ = tts.synthesize(text, voice_style=st, lang='fr', total_steps=steps, speed=speed)
        w = trim(np.squeeze(w).astype('float32'), 44100)
        w = w * (0.12 / max(1e-4, float(np.sqrt((w ** 2).mean()))))      # même niveau partout
        out = OUT / f'{path}.mp3'
        out.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory() as tmp:
            wav = Path(tmp) / 'a.wav'
            sf.write(wav, w, 44100, subtype='FLOAT')
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(wav), '-af', chain, '-ac', '1', '-ar', '32000', '-b:a', '56k', str(out)], check=True)


main()
