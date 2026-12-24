// All sound is synthesized with WebAudio so the game ships with zero audio assets.
export class AudioFX {
  constructor() {
    this.ctx = null;
    this.volume = 0.6;
  }

  init() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);

    const len = this.ctx.sampleRate * 2;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    this.rainGain = this._loop(2500, 'highpass', 0);
    this.windGain = this._loop(500, 'lowpass', 0);
    this.cityGain = this._loop(300, 'lowpass', 0.05);
  }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }

  _loop(freq, type, gain) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = this.ctx.createGain(); g.gain.value = gain;
    src.connect(f); f.connect(g); g.connect(this.master); src.start();
    return g;
  }

  _noise(dur, freq, type, gain, freqEnd) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }

  _tone(freq, dur, type, gain, freqEnd) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }

  thwip() { this._noise(0.18, 4000, 'bandpass', 0.5, 900); }
  punch() { this._tone(120, 0.12, 'sine', 0.6, 50); this._noise(0.08, 1500, 'lowpass', 0.4); }
  heavy() { this._tone(80, 0.3, 'sine', 0.8, 30); this._noise(0.2, 800, 'lowpass', 0.6); }
  hurt() { this._tone(200, 0.2, 'sawtooth', 0.2, 90); }
  gun() { this._noise(0.12, 2500, 'bandpass', 0.35, 400); }
  explode() { this._noise(1.2, 600, 'lowpass', 0.9, 60); this._tone(60, 0.8, 'sine', 0.7, 25); }
  sense() { this._tone(880, 0.15, 'square', 0.08, 1320); }
  levelUp() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this._tone(f, 0.25, 'triangle', 0.2), i * 90)); }
  success() { [392, 523, 659].forEach((f, i) => setTimeout(() => this._tone(f, 0.3, 'triangle', 0.2), i * 110)); }
  alert() { this._tone(660, 0.18, 'square', 0.1); setTimeout(() => this._tone(880, 0.18, 'square', 0.1), 200); }
  bell() { [0, 1, 2].forEach((i) => setTimeout(() => { this._tone(196, 3, 'sine', 0.5, 190); this._tone(392.5, 2.5, 'sine', 0.2); this._tone(589, 2, 'sine', 0.12); }, i * 1400)); }
  thunder(delay = 0) { setTimeout(() => { this._noise(3.5, 300, 'lowpass', 1.0, 40); }, delay); }
  siren() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(700, t);
    for (let i = 0; i < 6; i++) o.frequency.linearRampToValueAtTime(i % 2 ? 700 : 1000, t + i * 0.35 + 0.35);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.06, t); g.gain.linearRampToValueAtTime(0.001, t + 2.2);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 2.3);
  }

  setAmbience(rain, wind, city) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.rainGain.gain.setTargetAtTime(rain * 0.25, t, 0.3);
    this.windGain.gain.setTargetAtTime(wind * 0.5, t, 0.15);
    this.cityGain.gain.setTargetAtTime(city * 0.08, t, 0.5);
  }
}
