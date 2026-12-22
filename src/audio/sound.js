// Procedural WebAudio synth engine for Orion Run.
// Zero external asset dependencies; balanced gain & rate-limiting so huge armies sound crisp, not clipped.

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastShotAt = 0;
    this.lastTickAt = 0;
    this.lastEnemyHitAt = 0;
    this.lastVoiceAt = 0;
    this.masterGain = null;
    this.bgmGain = null;
    this.bgmFilter = null;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.bgmMode = null;
    this.bgmActive = false;
    this._pendingMusicMode = null;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().then(() => this._flushPendingMusic()).catch(() => {});
      } else {
        this._flushPendingMusic();
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.28;
    this.masterGain.connect(this.ctx.destination);
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().then(() => this._flushPendingMusic()).catch(() => {});
    } else {
      this._flushPendingMusic();
    }
  }

  _flushPendingMusic() {
    if (this._pendingMusicMode && !this.bgmActive && this.ctx && this.ctx.state === 'running') {
      const m = this._pendingMusicMode;
      this._pendingMusicMode = null;
      this._startMusicLoop(m);
    }
  }

  setMuted(muted) {
    this.muted = !!muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.28, this.ctx.currentTime, 0.02);
    }
  }

  _ready() {
    if (this.muted) return false;
    if (!this.ctx) this.init();
    if (!this.ctx || this.ctx.state === 'suspended') return false;
    return true;
  }

  playShot(kind = 'pulse') {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const minGap = kind === 'minigun' ? 0.048 : kind === 'shotgun' ? 0.095 : 0.068;
    if (now - this.lastShotAt < minGap) return;
    this.lastShotAt = now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.connect(gain);
    gain.connect(this.masterGain);

    if (kind === 'shotgun') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(68, now + 0.08);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      osc.start(now);
      osc.stop(now + 0.09);
    } else if (kind === 'minigun') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(620 + Math.random() * 90, now);
      osc.frequency.exponentialRampToValueAtTime(260, now + 0.036);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      osc.start(now);
      osc.stop(now + 0.045);
    } else if (kind === 'laser') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.085);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.start(now);
      osc.stop(now + 0.095);
    } else if (kind === 'rocket') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(175, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.11);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.start(now);
      osc.stop(now + 0.125);
    } else if (kind === 'chain') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(840 + Math.random() * 140, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.055);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.start(now);
      osc.stop(now + 0.065);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520 + Math.random() * 50, now);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.05);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.start(now);
      osc.stop(now + 0.06);
    }
  }

  // Rising harmonic tick when shooting a gate or crate
  playGateTick(value = 0) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    if (now - this.lastTickAt < 0.042) return;
    this.lastTickAt = now;

    const clamped = Math.max(-15, Math.min(30, value));
    const freq = 340 + (clamped + 15) * 14;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.18, now + 0.045);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  // Joyful chord when flipping a red gate into Orion blue/cyan
  playGateFlip() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.032;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.21);
    });
  }

  playGatePass(positive = true) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const freqs = positive ? [440, 587.33, 880] : [220, 165, 115];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = positive ? 'sine' : 'sawtooth';
      const t = now + idx * 0.04;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(positive ? 0.18 : 0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }

  playWeaponPickup() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const notes = [392, 523.25, 659.25, 987.77];
    notes.forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.045;
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  }

  playEnemyPop() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    if (now - this.lastEnemyHitAt < 0.045) return;
    this.lastEnemyHitAt = now;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(300 + Math.random() * 120, now);
    osc.frequency.exponentialRampToValueAtTime(85, now + 0.065);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  playExplosion(big = false) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const dur = big ? 0.55 : 0.24;

    // Noise burst
    const sampleCount = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / sampleCount, 1.5);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(big ? 900 : 1200, now);
    filter.frequency.exponentialRampToValueAtTime(110, now + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(big ? 0.34 : 0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);

    // Sub punch
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(big ? 135 : 110, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + dur);
    subGain.gain.setValueAtTime(big ? 0.36 : 0.2, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + dur + 0.02);
  }

  playBossWarning() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.26;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240, t);
      osc.frequency.linearRampToValueAtTime(420, t + 0.14);
      osc.frequency.linearRampToValueAtTime(210, t + 0.23);
      gain.gain.setValueAtTime(0.15, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.25);
    }
  }

  playVictory() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const melody = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    melody.forEach((f, i) => {
      const t = now + i * 0.08;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  }

  playDefeat() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const melody = [330, 277.18, 220, 146.83];
    melody.forEach((f, i) => {
      const t = now + i * 0.11;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.15, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }

  playUiClick() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.045);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playFerrariRoar() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    // Growling V12 dual-sawtooth rev + triumph chime!
    [1, 1.5].forEach((mult, idx) => {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, now);
      filter.frequency.exponentialRampToValueAtTime(1900, now + 0.28);
      filter.frequency.exponentialRampToValueAtTime(750, now + 0.65);

      osc.frequency.setValueAtTime(72 * mult, now);
      osc.frequency.exponentialRampToValueAtTime(220 * mult, now + 0.26);
      osc.frequency.exponentialRampToValueAtTime(165 * mult, now + 0.42);
      osc.frequency.exponentialRampToValueAtTime(280 * mult, now + 0.68);

      gain.gain.setValueAtTime(idx === 0 ? 0.24 : 0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.75);
    });

    // Golden reward fanfare sparkle on top
    [659.25, 880, 1174.66, 1567.98].forEach((f, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + 0.08 + i * 0.055;
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  // Michael Jackson iconic high falsetto "ХИ-ХИ! / HEE-HEE!" formant giggle synth!
  playHeeHee() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const syllables = [
      { delay: 0.0, f0: 740, f1: 980, dur: 0.13 },
      { delay: 0.17, f0: 880, f1: 1180, dur: 0.19 },
    ];
    for (const s of syllables) {
      const t = now + s.delay;
      const osc = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const bp = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      // Bandpass formant centered near "ee" vowel (~2300 Hz)
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2250, t);
      bp.Q.setValueAtTime(3.2, t);

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(s.f0, t);
      osc.frequency.exponentialRampToValueAtTime(s.f1, t + s.dur * 0.6);
      osc.frequency.exponentialRampToValueAtTime(s.f1 * 0.92, t + s.dur);

      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(s.f0 * 2, t);
      osc2.frequency.exponentialRampToValueAtTime(s.f1 * 2, t + s.dur * 0.6);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.28, t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, t + s.dur);

      osc.connect(bp);
      osc2.connect(bp);
      bp.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc2.start(t);
      osc.stop(t + s.dur + 0.02);
      osc2.stop(t + s.dur + 0.02);
    }
  }

  playIceBlast() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    [1320, 1760, 2093].forEach((f, i) => {
      const t = now + i * 0.03;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.35, t + 0.14);
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  playBombThrow() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.16);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  // ==================== CINEMATIC WINTER SYNTHWAVE INTRO & ENDING AUDIO ====================

  // Soft character-pitched wooden/marimba dialogue blip (Celeste / Hades / VN style)
  playVoiceBlip(speakerId = 'dima') {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    if (now - this.lastVoiceAt < 0.072) return;
    this.lastVoiceAt = now;

    const pitchMap = {
      dima: 248,
      igor: 286,
      valeria: 382,
      katya: 408,
      alena: 432,
      natasha: 468,
      katyaz: 494,
      vasilisa: 520,
    };
    const base = pitchMap[speakerId] || 340;
    const freq = base * (0.96 + Math.random() * 0.08);

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.04, now + 0.036);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.048, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.044);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.048);
  }

  // Soft glassy two-note chime when advancing story dialogue
  playDialogueAdvance() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25].forEach((f, idx) => {
      const t = now + idx * 0.035;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.065, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.14);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  // Understated cinematic sub-swell + soft cyber shimmer when Dima reveals the rogue AI
  playStoryTwist() {
    if (!this._ready()) return;
    const now = this.ctx.currentTime;

    // Warm cinematic sub drop (gentle, never harsh)
    const sub = this.ctx.createOscillator();
    const subG = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(118, now);
    sub.frequency.exponentialRampToValueAtTime(46, now + 0.72);
    subG.gain.setValueAtTime(0.001, now);
    subG.gain.linearRampToValueAtTime(0.24, now + 0.06);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
    sub.connect(subG);
    subG.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.84);

    // Subtle descending digital frost shimmer
    [880, 659.25, 587.33, 440].forEach((f, i) => {
      const t = now + 0.04 + i * 0.065;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.055, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.34);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  // Start gentle ambient holiday-synthwave background music (auto-unlocks cleanly on first tap on iOS/Chrome)
  startSceneMusic(mode = 'cozy') {
    this.bgmMode = mode;
    this._pendingMusicMode = mode;
    this.init();
    if (this.ctx && this.ctx.state === 'running') {
      this._pendingMusicMode = null;
      if (!this.bgmActive) {
        this._startMusicLoop(mode);
      } else {
        this.setSceneMusicMood(mode);
      }
    }
  }

  setSceneMusicMood(mode) {
    this.bgmMode = mode;
    if (this._pendingMusicMode) {
      this._pendingMusicMode = mode;
    }
    if (this.bgmFilter && this.ctx) {
      const cutoff = mode === 'heroic' ? 1280 : mode === 'celebration' ? 1520 : 960;
      this.bgmFilter.frequency.setTargetAtTime(cutoff, this.ctx.currentTime, 0.35);
    }
  }

  _startMusicLoop(mode) {
    if (!this.ctx || !this.masterGain) return;
    this.stopSceneMusic(true);

    this.bgmMode = mode;
    this.bgmActive = true;
    this.bgmStep = 0;

    this.bgmFilter = this.ctx.createBiquadFilter();
    this.bgmFilter.type = 'lowpass';
    this.bgmFilter.frequency.value = mode === 'heroic' ? 1280 : mode === 'celebration' ? 1520 : 960;
    this.bgmFilter.Q.value = 0.65;

    this.bgmGain = this.ctx.createGain();
    const now = this.ctx.currentTime;
    this.bgmGain.gain.setValueAtTime(0.0008, now);
    this.bgmGain.gain.linearRampToValueAtTime(0.46, now + 1.1);

    this.bgmFilter.connect(this.bgmGain);
    this.bgmGain.connect(this.masterGain);

    // Warm cinematic progressions:
    // cozy/heroic: Am9 -> Fmaj7 -> Cmaj7 -> Em7 (atmospheric, lightly epic, winter night vibe)
    // celebration: Cmaj7 -> G6 -> Am9 -> Fmaj7 (bright festive holiday glow)
    const PROG_INTRO = [
      { bass: 110.0, pad: [220.0, 261.63, 329.63, 493.88], bells: [659.25, 880.0, 987.77, 1318.51] }, // Am9
      { bass: 87.31, pad: [174.61, 220.0, 261.63, 329.63], bells: [523.25, 659.25, 880.0, 1046.5] },  // Fmaj7
      { bass: 130.81, pad: [196.0, 261.63, 329.63, 493.88], bells: [659.25, 783.99, 987.77, 1046.5] }, // Cmaj7
      { bass: 98.0, pad: [196.0, 246.94, 293.66, 392.0], bells: [587.33, 783.99, 987.77, 1174.66] },   // G6/Em
    ];
    const PROG_CELEBRATE = [
      { bass: 130.81, pad: [261.63, 329.63, 392.0, 493.88], bells: [783.99, 1046.5, 1318.51, 1567.98] }, // Cmaj7
      { bass: 98.0, pad: [196.0, 246.94, 329.63, 392.0], bells: [783.99, 987.77, 1174.66, 1479.98] },    // G6
      { bass: 110.0, pad: [220.0, 261.63, 329.63, 493.88], bells: [659.25, 880.0, 1046.5, 1318.51] },    // Am9
      { bass: 87.31, pad: [174.61, 220.0, 261.63, 329.63], bells: [659.25, 880.0, 1046.5, 1318.51] },    // Fmaj7
    ];

    const stepMs = 420; // ~71 BPM relaxed half-bar / ~142 BPM eighth sparkle
    const tick = () => {
      if (!this.bgmActive || !this.ctx || !this.bgmFilter) return;
      if (this.ctx.state !== 'running') return;

      const t = this.ctx.currentTime + 0.02;
      const prog = this.bgmMode === 'celebration' ? PROG_CELEBRATE : PROG_INTRO;
      const bar = Math.floor(this.bgmStep / 8) % prog.length;
      const beatInBar = this.bgmStep % 8;
      const chord = prog[bar];

      // 1. Lush warm synth pad swells smoothly at the start of every 8-step bar (~3.36s)
      if (beatInBar === 0) {
        chord.pad.forEach((freq, idx) => {
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(freq, t);
          osc.detune.setValueAtTime((idx - 1.5) * 4.5, t);
          const dur = (stepMs * 8.4) / 1000;
          g.gain.setValueAtTime(0.0005, t);
          g.gain.linearRampToValueAtTime(0.058, t + 0.75);
          g.gain.linearRampToValueAtTime(0.044, t + dur - 0.75);
          g.gain.exponentialRampToValueAtTime(0.0006, t + dur);
          osc.connect(g);
          g.connect(this.bgmFilter);
          osc.start(t);
          osc.stop(t + dur + 0.05);
        });
      }

      // 2. Subtle deep cinematic pulse bass (soft heartbeat every 2 steps in heroic/celebration, gentle every 4 in cozy)
      const playBass =
        this.bgmMode === 'heroic'
          ? beatInBar % 2 === 0
          : this.bgmMode === 'celebration'
          ? beatInBar === 0 || beatInBar === 4 || beatInBar === 6
          : beatInBar === 0 || beatInBar === 4;
      if (playBass) {
        const sub = this.ctx.createOscillator();
        const sg = this.ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(chord.bass, t);
        const accent = beatInBar === 0 ? 1.15 : 0.72;
        const amp = (this.bgmMode === 'heroic' ? 0.14 : 0.095) * accent;
        const dur = this.bgmMode === 'heroic' ? 0.42 : 0.75;
        sg.gain.setValueAtTime(0.0008, t);
        sg.gain.linearRampToValueAtTime(amp, t + 0.035);
        sg.gain.exponentialRampToValueAtTime(0.0008, t + dur);
        sub.connect(sg);
        sg.connect(this.bgmFilter);
        sub.start(t);
        sub.stop(t + dur + 0.04);
      }

      // 3. Delicate winter celesta / holiday music-box sparkle notes
      const bellPattern =
        this.bgmMode === 'celebration'
          ? [0, 2, 1, 3, 2, 0, 3, 1]
          : [0, -1, 1, -1, 2, 3, -1, 1];
      const bellIdx = bellPattern[beatInBar];
      if (bellIdx >= 0) {
        const bf = chord.bells[bellIdx % chord.bells.length];
        const bell = this.ctx.createOscillator();
        const over = this.ctx.createOscillator();
        const bg = this.ctx.createGain();
        const og = this.ctx.createGain();
        bell.type = 'sine';
        over.type = 'sine';
        bell.frequency.setValueAtTime(bf, t);
        over.frequency.setValueAtTime(bf * 2, t);
        const bellAmp = this.bgmMode === 'celebration' ? 0.052 : 0.04;
        bg.gain.setValueAtTime(0.0005, t);
        bg.gain.linearRampToValueAtTime(bellAmp, t + 0.012);
        bg.gain.exponentialRampToValueAtTime(0.0006, t + 0.92);
        og.gain.setValueAtTime(0.0003, t);
        og.gain.linearRampToValueAtTime(bellAmp * 0.2, t + 0.01);
        og.gain.exponentialRampToValueAtTime(0.0005, t + 0.32);

        bell.connect(bg);
        over.connect(og);
        bg.connect(this.bgmGain); // bypass lowpass slightly so winter bells stay airy & crystalline
        og.connect(this.bgmGain);
        bell.start(t);
        over.start(t);
        bell.stop(t + 0.96);
        over.stop(t + 0.36);
      }

      this.bgmStep += 1;
    };

    tick();
    this.bgmTimer = setInterval(tick, stepMs);
  }

  stopSceneMusic(immediate = false) {
    this._pendingMusicMode = null;
    this.bgmActive = false;
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    const g = this.bgmGain;
    const f = this.bgmFilter;
    this.bgmGain = null;
    this.bgmFilter = null;
    if (g && this.ctx) {
      const now = this.ctx.currentTime;
      if (immediate) {
        try { g.disconnect(); } catch {}
        try { if (f) f.disconnect(); } catch {}
      } else {
        try {
          g.gain.cancelScheduledValues(now);
          g.gain.setValueAtTime(Math.max(0.001, g.gain.value), now);
          g.gain.exponentialRampToValueAtTime(0.0005, now + 0.45);
          setTimeout(() => {
            try { g.disconnect(); } catch {}
            try { if (f) f.disconnect(); } catch {}
          }, 520);
        } catch {}
      }
    }
  }
}

export const sound = new SoundEngine();
