class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.lastShotAt = 0;
    this.lastHitAt = 0;
  }

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = muted;
  }

  _canPlay() {
    return !this.muted && this.ctx && this.ctx.state === 'running';
  }

  playTone({ type = 'sine', startFreq, endFreq, duration, gain = 0.12, delay = 0 }) {
    if (!this._canPlay()) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    if (endFreq && endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    amp.gain.setValueAtTime(gain, now);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(amp);
    amp.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  playNoise({ duration = 0.25, gain = 0.18, filterFreq = 800 }) {
    if (!this._canPlay()) return;
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    }

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq, this.ctx.currentTime);

    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(gain, this.ctx.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + duration);

    source.connect(filter);
    filter.connect(amp);
    amp.connect(this.ctx.destination);
    source.start();
  }

  shoot(level = 1) {
    const now = performance.now();
    if (now - this.lastShotAt < 45) return;
    this.lastShotAt = now;
    this.playTone({
      type: level >= 3 ? 'triangle' : 'square',
      startFreq: 680 + level * 55,
      endFreq: 210,
      duration: 0.065,
      gain: 0.045,
    });
  }

  hit() {
    const now = performance.now();
    if (now - this.lastHitAt < 35) return;
    this.lastHitAt = now;
    this.playTone({
      type: 'triangle',
      startFreq: 290,
      endFreq: 120,
      duration: 0.04,
      gain: 0.05,
    });
  }

  explode(large = false) {
    this.playNoise({
      duration: large ? 0.55 : 0.22,
      gain: large ? 0.26 : 0.14,
      filterFreq: large ? 620 : 1100,
    });
    this.playTone({
      type: 'sawtooth',
      startFreq: large ? 150 : 210,
      endFreq: 32,
      duration: large ? 0.45 : 0.18,
      gain: large ? 0.16 : 0.09,
    });
  }

  powerup() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.playTone({
        type: 'sine',
        startFreq: freq,
        endFreq: freq * 1.04,
        duration: 0.09,
        gain: 0.09,
        delay: idx * 0.045,
      });
    });
  }

  shieldBreak() {
    this.playTone({
      type: 'sawtooth',
      startFreq: 760,
      endFreq: 130,
      duration: 0.28,
      gain: 0.14,
    });
  }

  playerDamage() {
    this.playNoise({ duration: 0.35, gain: 0.24, filterFreq: 700 });
    this.playTone({
      type: 'square',
      startFreq: 200,
      endFreq: 45,
      duration: 0.32,
      gain: 0.16,
    });
  }

  bomb() {
    this.playNoise({ duration: 0.75, gain: 0.3, filterFreq: 950 });
    this.playTone({
      type: 'sine',
      startFreq: 440,
      endFreq: 40,
      duration: 0.7,
      gain: 0.2,
    });
  }

  bossWarning() {
    for (let i = 0; i < 3; i++) {
      this.playTone({
        type: 'sawtooth',
        startFreq: 420,
        endFreq: 260,
        duration: 0.22,
        gain: 0.11,
        delay: i * 0.3,
      });
    }
  }
}
