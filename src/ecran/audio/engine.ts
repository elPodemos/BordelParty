// Les bruitages sont synthétisés en direct (Web Audio). Les musiques sont des morceaux libres
// (voir public/music/CREDITS.md), lus en boucle avec des fondus enchaînés.
// Le navigateur exige un clic avant de jouer du son : voir unlock().

export type Sfx =
  | 'punch' | 'heavy' | 'bonk' | 'whoosh' | 'jump' | 'grab' | 'throw' | 'escape'
  | 'splat' | 'gore' | 'scream' | 'fall' | 'cut'
  | 'crush' | 'warn' | 'trapWarn' | 'trapOpen' | 'lever'
  | 'beep' | 'go' | 'sudden' | 'win'
  | 'shotgun' | 'explosion' | 'harpoon' | 'pickup' | 'drop' | 'ghost' | 'push' | 'break' | 'tick'
  | 'event' | 'fire' | 'whistle' | 'splash'
  | 'gong' | 'creak' | 'crack' | 'cork' | 'rocket' | 'firework' | 'geyser' | 'bamboo' | 'rumble' | 'roar' | 'swing' | 'button';

export type MusicMode = 'off' | 'lobby' | 'fight' | 'sudden';
export type LoopId = 'saw' | 'chainsaw' | 'wind';

const IN_SCALE = [0, 1, 5, 7, 8]; // gamme « in » (miyako-bushi) : sonne tout de suite japonais

function midi(n: number): number { return 440 * Math.pow(2, (n - 69) / 12); }

class AudioEngine {
  private ctx?: AudioContext;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private voiceBus!: GainNode;
  private unlockFns: (() => void)[] = [];
  private duck!: GainNode;
  private noiseBuf!: AudioBuffer;
  private loops = new Map<LoopId, { gain: GainNode; osc: OscillatorNode[]; pan: StereoPannerNode | null }>();
  private listeners = new Set<() => void>();

  muted = localStorage.getItem('bp-mute') === '1';
  /** Volumes réglables (0 à 1), gardés d'une soirée à l'autre. */
  vol: { master: number; music: number; sfx: number; voice: number } = (() => {
    const def = { master: 0.5, music: 0.45, sfx: 0.6, voice: 0.9 };
    try { return { ...def, ...JSON.parse(localStorage.getItem('bp-vol') ?? '{}') }; } catch { return def; }
  })();
  unlocked = false;

  // musique
  private mode: MusicMode = 'off';
  private wanted: MusicMode = 'off';
  private seq = 0;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private current: { src: AudioBufferSourceNode; gain: GainNode } | null = null;

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  private emit(): void { this.listeners.forEach((fn) => fn()); }

  /** Appelé une fois, quand le son démarre. */
  onUnlock(fn: () => void): void { this.unlockFns.push(fn); }

  /** À appeler depuis un clic ou un appui (exigence des navigateurs). */
  unlock(): void {
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.vol.master * 0.9;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4;
      this.master.connect(comp).connect(ctx.destination);
      this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = this.vol.sfx; this.sfxBus.connect(this.master);
      this.voiceBus = ctx.createGain(); this.voiceBus.gain.value = this.vol.voice * 1.5; this.voiceBus.connect(this.master);
      this.duck = ctx.createGain(); this.duck.connect(this.master);
      this.musicBus = ctx.createGain(); this.musicBus.gain.value = this.vol.music * 0.5; this.musicBus.connect(this.duck);
      this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    void this.ctx.resume();
    if (!this.unlocked) {
      this.unlocked = true;
      for (const m of ['lobby', 'fight', 'sudden'] as const) void this.load(m); // préchargement
      this.music(this.wanted);
      this.unlockFns.forEach((fn) => fn());
      this.emit();
    }
  }

  toggleMute(): void {
    this.muted = !this.muted;
    localStorage.setItem('bp-mute', this.muted ? '1' : '0');
    this.applyVolumes();
    this.emit();
  }

  setVolume(kind: 'master' | 'music' | 'sfx' | 'voice', v: number): void {
    this.vol[kind] = Math.max(0, Math.min(1, v));
    localStorage.setItem('bp-vol', JSON.stringify(this.vol));
    this.applyVolumes();
    this.emit();
  }

  private applyVolumes(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.vol.master * 0.9, now, 0.05);
    this.musicBus.gain.setTargetAtTime(this.vol.music * 0.5, now, 0.05);
    this.sfxBus.gain.setTargetAtTime(this.vol.sfx, now, 0.05);
    this.voiceBus.gain.setTargetAtTime(this.vol.voice * 1.5, now, 0.05);
  }

  /** Baisse la musique pendant que le commentateur parle. */
  ducking(on: boolean): void {
    if (this.ctx) this.duck.gain.setTargetAtTime(on ? 0.35 : 1, this.ctx.currentTime, 0.12);
  }

  /* ------------------------------------------------------------ briques */

  private out(pan: number, vol: number): AudioNode {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.value = vol;
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      g.connect(p).connect(this.sfxBus);
    } else g.connect(this.sfxBus);
    return g;
  }

  private tone(dest: AudioNode, type: OscillatorType, f0: number, f1: number, t: number, dur: number, vol: number, attack = 0.004): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
  }

  private noise(dest: AudioNode, filter: BiquadFilterType, f0: number, f1: number, t: number, dur: number, vol: number, q = 1, attack = 0.003): void {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const bq = ctx.createBiquadFilter();
    bq.type = filter; bq.Q.value = q;
    bq.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) bq.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(bq).connect(g).connect(dest);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }

  /* ------------------------------------------------------------ bruitages */

  play(name: Sfx, pan = 0, vol = 1): void {
    if (!this.ctx || !this.unlocked || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + 0.005;
    const o = this.out(pan * 0.7, vol);
    const r = (a: number, b: number) => a + Math.random() * (b - a);
    switch (name) {
      case 'punch':
        this.noise(o, 'lowpass', 1800, 300, t, 0.09, 0.9);
        this.tone(o, 'sine', r(150, 180), 55, t, 0.12, 0.9);
        break;
      case 'heavy':
        this.noise(o, 'lowpass', 2500, 200, t, 0.14, 1);
        this.tone(o, 'sine', 120, 38, t, 0.22, 1);
        this.noise(o, 'highpass', 3000, 3000, t + 0.01, 0.05, 0.4);
        break;
      case 'bonk':
        for (const [f, v, d] of [[520, 0.5, 0.7], [1247, 0.3, 0.5], [1810, 0.2, 0.35], [2650, 0.1, 0.25]] as const) this.tone(o, 'sine', f, f * 0.98, t, d, v);
        this.noise(o, 'bandpass', 900, 900, t, 0.04, 0.5, 2);
        break;
      case 'whoosh':
        this.noise(o, 'bandpass', 400, 2400, t, 0.22, 0.5, 1.5, 0.05);
        break;
      case 'jump':
        this.tone(o, 'sine', 280, 620, t, 0.13, 0.25);
        break;
      case 'grab':
        this.noise(o, 'bandpass', 1400, 600, t, 0.08, 0.6, 2);
        this.tone(o, 'triangle', 200, 120, t, 0.1, 0.4);
        break;
      case 'throw':
        this.noise(o, 'bandpass', 300, 1800, t, 0.35, 0.6, 1.2, 0.08);
        break;
      case 'escape':
        this.tone(o, 'square', 400, 800, t, 0.12, 0.15);
        break;
      case 'splat':
        this.noise(o, 'lowpass', 900, 200, t, 0.22, 0.8);
        this.noise(o, 'bandpass', r(250, 400), 150, t + 0.02, 0.18, 0.6, 3);
        this.tone(o, 'sine', 90, 40, t, 0.15, 0.6);
        break;
      case 'gore':
        this.noise(o, 'lowpass', 1400, 150, t, 0.45, 1);
        for (let i = 0; i < 4; i++) this.noise(o, 'bandpass', r(300, 900), 120, t + i * r(0.04, 0.08), 0.14, 0.7, 4);
        this.noise(o, 'highpass', 2500, 1200, t, 0.12, 0.5);
        this.tone(o, 'sine', 80, 30, t, 0.35, 0.8);
        break;
      case 'scream': {
        // cri de dessin animé : dent de scie filtrée, vibrato rapide, qui retombe
        const ctx = this.ctx;
        const osc = ctx.createOscillator(); osc.type = 'sawtooth';
        const base = r(520, 760);
        osc.frequency.setValueAtTime(base, t);
        osc.frequency.linearRampToValueAtTime(base * 1.25, t + 0.12);
        osc.frequency.exponentialRampToValueAtTime(base * 0.35, t + 0.85);
        const lfo = ctx.createOscillator(); lfo.frequency.value = 28;
        const lg = ctx.createGain(); lg.gain.value = 26;
        lfo.connect(lg).connect(osc.frequency);
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = 3;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.5, t + 0.03);
        g.gain.setValueAtTime(0.5, t + 0.55);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
        osc.connect(bp).connect(g).connect(o);
        osc.start(t); lfo.start(t); osc.stop(t + 0.95); lfo.stop(t + 0.95);
        break;
      }
      case 'fall':
        this.tone(o, 'sine', 1400, 180, t, 0.9, 0.22, 0.02);
        break;
      case 'cut':
        this.tone(o, 'sawtooth', 900, 2600, t, 0.25, 0.25);
        this.noise(o, 'highpass', 4000, 2000, t, 0.3, 0.6);
        break;
      case 'crush':
        this.tone(o, 'sine', 70, 28, t, 0.6, 1);
        this.noise(o, 'lowpass', 600, 80, t, 0.5, 1);
        this.noise(o, 'bandpass', 2000, 800, t, 0.1, 0.5, 2);
        break;
      case 'warn':
        this.tone(o, 'square', 880, 880, t, 0.09, 0.12);
        this.tone(o, 'square', 880, 880, t + 0.16, 0.09, 0.12);
        break;
      case 'trapWarn':
        for (let i = 0; i < 3; i++) this.tone(o, 'sawtooth', r(90, 130), r(70, 90), t + i * 0.12, 0.1, 0.18);
        break;
      case 'trapOpen':
        this.noise(o, 'lowpass', 500, 100, t, 0.3, 0.8);
        this.tone(o, 'sine', 90, 50, t, 0.25, 0.6);
        break;
      case 'lever':
        this.noise(o, 'highpass', 3000, 3000, t, 0.03, 0.6);
        this.tone(o, 'square', 220, 140, t, 0.08, 0.25);
        this.noise(o, 'highpass', 2500, 2500, t + 0.12, 0.03, 0.5);
        break;
      case 'beep':
        this.tone(o, 'triangle', 660, 660, t, 0.18, 0.45);
        this.drum(o, t, 0.8);
        break;
      case 'go':
        for (const [f, v] of [[180, 0.6], [271, 0.4], [402, 0.25], [560, 0.15]] as const) this.tone(o, 'sine', f, f * 0.995, t, 2.2, v, 0.01);
        this.drum(o, t, 1.2);
        this.noise(o, 'bandpass', 3500, 2500, t, 1.2, 0.25, 0.8, 0.01);
        break;
      case 'sudden':
        for (let i = 0; i < 4; i++) this.drum(o, t + i * 0.14, 1);
        this.tone(o, 'sawtooth', 220, 110, t, 0.9, 0.18);
        break;
      case 'win':
        [0, 2, 3, 4, 7].forEach((k, i) => this.tone(o, 'triangle', midi(74 + IN_SCALE[k % 5] + 12 * Math.floor(k / 5)), 0, t + i * 0.11, 0.5, 0.3));
        for (const [f, v] of [[180, 0.5], [271, 0.3]] as const) this.tone(o, 'sine', f, f, t + 0.55, 2, v, 0.01);
        break;
      case 'shotgun':
        this.noise(o, 'lowpass', 5000, 300, t, 0.35, 1, 0.7, 0.001);
        this.tone(o, 'sine', 110, 35, t, 0.3, 1);
        this.noise(o, 'bandpass', 1200, 600, t + 0.35, 0.06, 0.4, 3); // pompe
        this.noise(o, 'bandpass', 900, 500, t + 0.47, 0.06, 0.4, 3);
        break;
      case 'explosion':
        this.noise(o, 'lowpass', 1600, 60, t, 1.2, 1, 0.7, 0.002);
        this.tone(o, 'sine', 60, 22, t, 0.9, 1);
        this.noise(o, 'highpass', 3000, 1000, t, 0.25, 0.4);
        break;
      case 'harpoon':
        this.tone(o, 'triangle', 320, 110, t, 0.3, 0.5);
        this.noise(o, 'bandpass', 2400, 900, t, 0.25, 0.4, 2);
        break;
      case 'pickup':
        this.tone(o, 'triangle', 880, 880, t, 0.08, 0.3);
        this.tone(o, 'triangle', 1318, 1318, t + 0.07, 0.14, 0.3);
        break;
      case 'drop':
        this.tone(o, 'sine', 300, 120, t, 0.12, 0.4);
        this.noise(o, 'lowpass', 800, 200, t, 0.1, 0.4);
        break;
      case 'ghost': {
        this.tone(o, 'sine', 620, 300, t, 0.9, 0.18, 0.15);
        this.tone(o, 'sine', 628, 304, t, 0.9, 0.12, 0.15);
        break;
      }
      case 'push':
        this.noise(o, 'bandpass', 600, 2500, t, 0.3, 0.35, 2, 0.04);
        this.tone(o, 'sine', 500, 900, t, 0.2, 0.1);
        break;
      case 'break':
        this.noise(o, 'highpass', 2000, 800, t, 0.2, 0.6);
        this.tone(o, 'square', 300, 90, t, 0.18, 0.2);
        break;
      case 'event':
        // trois coups de cloche (kane) puis un taiko
        for (let i = 0; i < 3; i++) {
          this.tone(o, 'sine', 1720, 1700, t + i * 0.16, 0.3, 0.3);
          this.tone(o, 'sine', 2590, 2560, t + i * 0.16, 0.2, 0.18);
        }
        this.drum(o, t + 0.5, 1);
        break;
      case 'fire':
        this.noise(o, 'lowpass', 1200, 300, t, 0.6, 0.6, 0.7, 0.01);
        for (let i = 0; i < 6; i++) this.noise(o, 'highpass', 3000, 3000, t + Math.random() * 0.5, 0.02, 0.35);
        this.tone(o, 'sine', 80, 40, t, 0.3, 0.6);
        break;
      case 'splash':
        this.noise(o, 'bandpass', 700, 2600, t, 0.5, 0.9, 0.8, 0.005);
        this.noise(o, 'lowpass', 900, 200, t, 0.3, 0.6);
        for (let i = 0; i < 5; i++) this.tone(o, 'sine', 600 + Math.random() * 900, 1400 + Math.random() * 800, t + 0.15 + i * 0.07, 0.06, 0.12);
        break;
      case 'gong':
        for (const [f, v, d] of [[110, 0.7, 3], [166, 0.45, 2.6], [237, 0.3, 2.2], [331, 0.2, 1.8], [452, 0.12, 1.4]] as const) this.tone(o, 'sine', f, f * 0.99, t, d, v, 0.008);
        this.noise(o, 'lowpass', 800, 200, t, 0.2, 0.5);
        break;
      case 'creak':
        for (let i = 0; i < 4; i++) this.tone(o, 'sawtooth', 160 + Math.random() * 80, 90, t + i * 0.09, 0.12, 0.12);
        break;
      case 'crack':
        this.noise(o, 'highpass', 1500, 500, t, 0.25, 0.9, 0.7, 0.001);
        for (let i = 0; i < 5; i++) this.noise(o, 'bandpass', 600 + Math.random() * 1500, 300, t + i * 0.05, 0.06, 0.6, 3);
        this.tone(o, 'sine', 90, 40, t, 0.3, 0.6);
        break;
      case 'cork':
        this.noise(o, 'bandpass', 1800, 900, t, 0.05, 0.9, 2, 0.001);
        this.tone(o, 'sine', 900, 300, t, 0.06, 0.3);
        break;
      case 'rocket':
        this.noise(o, 'bandpass', 600, 4000, t, 0.7, 0.5, 2, 0.05);
        break;
      case 'firework':
        this.noise(o, 'lowpass', 2000, 200, t, 0.5, 0.9, 0.7, 0.002);
        for (let i = 0; i < 14; i++) this.noise(o, 'highpass', 4000, 4000, t + 0.1 + Math.random() * 0.8, 0.02, 0.3);
        break;
      case 'geyser':
        this.noise(o, 'highpass', 800, 2500, t, 1.2, 0.7, 0.6, 0.05);
        this.noise(o, 'lowpass', 500, 300, t, 1.0, 0.5);
        break;
      case 'bamboo':
        this.noise(o, 'bandpass', 400, 1600, t, 0.4, 0.4, 1, 0.1);
        this.tone(o, 'triangle', 300, 200, t + 0.45, 0.12, 0.6);
        this.tone(o, 'triangle', 420, 260, t + 0.5, 0.1, 0.4);
        this.noise(o, 'lowpass', 900, 200, t + 0.45, 0.2, 0.7);
        break;
      case 'rumble':
        this.noise(o, 'lowpass', 220, 120, t, 1.2, 0.8, 1, 0.1);
        this.tone(o, 'sawtooth', 45, 40, t, 1.2, 0.18, 0.1);
        break;
      case 'roar':
        for (let i = 0; i < 6; i++) this.drum(o, t + i * 0.12, 0.8);
        this.tone(o, 'sawtooth', 110, 70, t, 0.9, 0.2, 0.05);
        this.tone(o, 'square', 330, 220, t + 0.1, 0.6, 0.06, 0.05);
        break;
      case 'swing':
        this.noise(o, 'bandpass', 300, 1200, t, 0.45, 0.6, 2, 0.15);
        break;
      case 'button':
        this.tone(o, 'square', 700, 700, t, 0.05, 0.2);
        this.tone(o, 'square', 1050, 1050, t + 0.06, 0.08, 0.2);
        break;
      case 'whistle':
        this.tone(o, 'sine', 1800, 700, t, 0.5, 0.12, 0.03);
        break;
      case 'tick':
        this.noise(o, 'highpass', 5000, 5000, t, 0.02, 0.4);
        break;
    }
  }

  private drum(dest: AudioNode, t: number, vol: number): void {
    this.tone(dest, 'sine', 95, 42, t, 0.42, vol, 0.002);
    this.noise(dest, 'lowpass', 700, 120, t, 0.12, vol * 0.5);
  }

  /* ------------------------------------------------------------ boucles (scie, tronçonneuse) */

  loop(id: LoopId, vol: number, pan = 0, rev = 0): void {
    if (!this.ctx || !this.unlocked) return;
    let l = this.loops.get(id);
    if (!l) {
      const ctx = this.ctx;
      const gain = ctx.createGain(); gain.gain.value = 0;
      const out = this.out(0, 1);
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
      const osc: OscillatorNode[] = [];
      if (id === 'wind') {
        const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
        bp.frequency.value = 420; bp.Q.value = 0.6;
        const lfo = ctx.createOscillator(); lfo.frequency.value = 0.3;
        const lg = ctx.createGain(); lg.gain.value = 260;
        lfo.connect(lg).connect(bp.frequency);
        src.connect(bp); bp.connect(gain);
        src.start(); lfo.start();
      } else if (id === 'saw') {
        bp.frequency.value = 2400;
        for (const f of [430, 437, 862]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(bp); osc.push(o); }
      } else {
        bp.frequency.value = 900;
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 75; o.connect(bp); osc.push(o);
        const lfo = ctx.createOscillator(); lfo.frequency.value = 22;
        const lg = ctx.createGain(); lg.gain.value = 0.5;
        const am = ctx.createGain(); am.gain.value = 0.5;
        lfo.connect(lg).connect(am.gain);
        bp.disconnect(); bp.connect(am);
        am.connect(gain);
        lfo.start();
      }
      if (id === 'saw') bp.connect(gain);
      if (p) gain.connect(p).connect(out); else gain.connect(out);
      osc.forEach((o) => o.start());
      l = { gain, osc, pan: p };
      this.loops.set(id, l);
    }
    const now = this.ctx.currentTime;
    l.gain.gain.setTargetAtTime(this.muted ? 0 : vol, now, 0.05);
    if (l.pan) l.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan * 0.7)), now, 0.05);
    if (id === 'chainsaw') l.osc[0].frequency.setTargetAtTime(75 + rev * 70, now, 0.06);
  }

  stopLoops(): void {
    for (const l of this.loops.values()) if (this.ctx) l.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
  }

  /* ------------------------------------------------------------ voix enregistrées */

  /** Télécharge et décode, quelques fichiers à la fois pour ne pas gêner le jeu. */
  async preload(files: string[]): Promise<void> {
    if (!this.ctx) return;
    const todo = [...files];
    await Promise.all(Array.from({ length: 6 }, async () => { for (let f = todo.shift(); f; f = todo.shift()) await this.buffer(f); }));
  }

  /** Enchaîne des enregistrements sans trou. Renvoie de quoi couper court. */
  speak(files: string[], onEnd: () => void): () => void {
    let live = true;
    const srcs: AudioBufferSourceNode[] = [];
    void Promise.all(files.map((f) => this.buffer(f))).then((bufs) => {
      if (!live || !this.ctx) return;
      const ok = bufs.filter((b): b is AudioBuffer => !!b);
      if (!ok.length) { onEnd(); return; }
      let t = this.ctx.currentTime + 0.02;
      for (const b of ok) {
        const s = this.ctx.createBufferSource();
        s.buffer = b;
        s.connect(this.voiceBus);
        s.start(t);
        t += b.duration + 0.03;
        srcs.push(s);
      }
      srcs[srcs.length - 1].onended = () => { if (live) onEnd(); };
    });
    return () => { live = false; for (const s of srcs) { try { s.stop(); } catch { /* déjà fini */ } } };
  }

  /** Un enregistrement court dans les bruitages. rate > 1 : plus aigu, plus « chibi ». */
  clip(file: string, pan: number, vol: number, rate: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const asked = this.ctx.currentTime;
    void this.buffer(file).then((b) => {
      if (!b || !this.ctx || this.ctx.currentTime - asked > 0.4) return; // arrivé trop tard : tant pis
      const s = this.ctx.createBufferSource();
      s.buffer = b;
      s.playbackRate.value = rate;
      s.connect(this.out(pan * 0.7, vol));
      s.start();
    });
  }

  /* ------------------------------------------------------------ musique */

  private load(mode: Exclude<MusicMode, 'off'>): Promise<AudioBuffer | null> { return this.buffer(TRACKS[mode].file); }

  private buffer(file: string): Promise<AudioBuffer | null> {
    const url = import.meta.env.BASE_URL + file;
    let p = this.buffers.get(url);
    if (!p) {
      const ctx = this.ctx!;
      p = fetch(url).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }).then((b) => ctx.decodeAudioData(b)).catch(() => null);
      this.buffers.set(url, p);
    }
    return p;
  }

  music(mode: MusicMode): void {
    this.wanted = mode;
    if (!this.ctx || !this.unlocked || mode === this.mode) return;
    this.mode = mode;
    const ctx = this.ctx, now = ctx.currentTime;
    const token = ++this.seq;
    // le morceau en cours s'efface
    if (this.current) {
      const { src, gain } = this.current;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + 1.2);
      src.stop(now + 1.3);
      this.current = null;
    }
    if (mode === 'off') return;
    void this.load(mode).then((buf) => {
      if (!buf || token !== this.seq || !this.ctx) return;
      const t = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(TRACKS[mode].level, t + (mode === 'sudden' ? 0.4 : 1.5));
      src.connect(gain).connect(this.musicBus);
      src.start(t);
      this.current = { src, gain };
    });
  }
}

/** Les morceaux et leur niveau (pour qu'ils sonnent aussi fort les uns que les autres). */
const TRACKS: Record<Exclude<MusicMode, 'off'>, { file: string; level: number }> = {
  lobby: { file: 'music/salon.ogg', level: 0.78 },       // -15,9 LUFS
  fight: { file: 'music/combat.ogg', level: 1 },          // -18,2 LUFS
  sudden: { file: 'music/mort-subite.ogg', level: 0.52 }, // -12,3 LUFS
};

export const audio = new AudioEngine();
