// All sound is synthesised at startup: impacts, servos, energy, ambience and an industrial drum loop.
const SR = 44100;
const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d));
const nz = () => Math.random() * 2 - 1;

export class GameAudio {
  constructor() { this.ctx = null; this.buf = {}; this.muted = false; this.job = null; }

  /** Synthesises the sounds one at a time while the start page is showing. start() finishes whatever is left. */
  async prepare() {
    if (!window.AudioBuffer) return;
    this.job ||= this.build(); while (!this.job.next().done) await new Promise((r) => setTimeout(r, 0));
  }

  async start() {
    if (this.ctx) return this.ctx.resume();
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    const ctx = (this.ctx = new C({ latencyHint: 'interactive' }));
    this.master = ctx.createGain(); this.master.gain.value = this.muted ? 0 : 0.85;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
    this.master.connect(comp).connect(ctx.destination);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = 0; this.musicBus.connect(this.master);
    this.job ||= this.build(); while (!this.job.next().done);
    this.loop('rain', 0.16);
    this.gate = this.loop('hum', 0.12, [0, 3, -44]);
    this.servo = [0, 1].map(() => { const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = 60; f.type = 'lowpass'; f.frequency.value = 480; g.gain.value = 0; o.connect(f).connect(g).connect(this.master); o.start(); return { o, f, g }; });
    this.music = this.loop('music', 1, null, this.musicBus);
    await ctx.resume();
  }

  make(name, dur, fn) {
    const n = Math.floor(dur * SR), b = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: SR }), d = b.getChannelData(0), s = { lp: 0, lp2: 0, ph: 0, ph2: 0 };
    let peak = 0;
    for (let i = 0; i < n; i++) { const v = fn(i / SR, s, i); d[i] = v; const a = Math.abs(v); if (a > peak) peak = a; }
    const k = 0.95 / (peak || 1); for (let i = 0; i < n; i++) d[i] *= k;
    this.buf[name] = b;
  }

  * build() {
    const TAU = Math.PI * 2, ring = (t, fs, d) => fs.reduce((a, f, i) => a + Math.sin(TAU * f * t) * Math.exp(-t / (d / (1 + i * 0.35))), 0);
    yield this.make('punch', 0.55, (t, s) => { s.lp += (nz() - s.lp) * 0.35; s.ph += TAU * (45 + 130 * Math.exp(-t * 26)) / SR; return Math.sin(s.ph) * env(t, 0.002, 0.13) * 1.2 + s.lp * env(t, 0.001, 0.035) * 1.6 + ring(t, [311, 487, 823, 1290], 0.13) * 0.16; });
    yield this.make('heavy', 1.0, (t, s) => { s.lp += (nz() - s.lp) * 0.2; s.ph += TAU * (32 + 95 * Math.exp(-t * 14)) / SR; return Math.sin(s.ph) * env(t, 0.002, 0.28) * 1.4 + s.lp * env(t, 0.001, 0.09) * 1.8 + ring(t, [173, 266, 419, 688], 0.3) * 0.16; });
    yield this.make('clang', 0.7, (t) => ring(t, [523, 841, 1307, 1973, 2711], 0.22) * 0.5 + nz() * env(t, 0.001, 0.012));
    yield this.make('step', 0.5, (t, s) => { s.lp += (nz() - s.lp) * 0.08; s.ph += TAU * (34 + 50 * Math.exp(-t * 20)) / SR; return Math.sin(s.ph) * env(t, 0.003, 0.11) + s.lp * env(t, 0.002, 0.09) * 1.3; });
    yield this.make('explode', 1.9, (t, s) => { s.lp += (nz() - s.lp) * (0.02 + 0.4 * Math.exp(-t * 5)); s.ph += TAU * (24 + 70 * Math.exp(-t * 9)) / SR; return s.lp * env(t, 0.002, 0.42) * 2 + Math.sin(s.ph) * env(t, 0.002, 0.4); });
    yield this.make('roar', 1.7, (t, s) => { const e = Math.min(1, t * 7) * Math.min(1, (1.7 - t) * 2.2), f = 62 + 46 * Math.sin(Math.min(1, t * 1.6) * Math.PI) + Math.sin(t * 61) * 7; s.ph += TAU * f / SR; s.ph2 += TAU * (f * 1.507 + 9 * Math.sin(t * 43)) / SR; const saw = (s.ph / Math.PI) % 2 - 1, saw2 = (s.ph2 / Math.PI) % 2 - 1, d = Math.tanh((saw + saw2 * 0.8 + nz() * 0.5) * 2.6); s.lp += (d - s.lp) * (0.05 + 0.14 * e); s.lp2 += (s.lp - s.lp2) * 0.5; return s.lp2 * e + ring(t, [233, 349, 587], 0.4) * 0.12; });
    yield this.make('boot', 2.4, (t, s) => { const f = 46 + 150 * Math.min(1, t / 1.5) ** 2; s.ph += TAU * f / SR; s.ph2 += TAU * f * 2.01 / SR; const hum = Math.tanh((Math.sin(s.ph) + Math.sin(s.ph2) * 0.5) * 1.8) * Math.min(1, t * 5) * Math.min(1, (2.4 - t) * 1.6); let v = hum * 0.5; [0.28, 0.42, 0.7, 1.05, 1.55].forEach((a, i) => { const d = t - a; if (d > 0 && d < 0.35) v += Math.sin(TAU * [660, 880, 990, 1320, 1760][i] * d) * Math.exp(-d / 0.05) * 0.4 + (d < 0.02 ? nz() * 0.5 : 0); }); return v; });
    yield this.make('servo', 0.9, (t, s) => { const e = Math.sin(Math.min(1, t / 0.9) * Math.PI) ** 0.6; s.ph += TAU * (120 + 210 * e) / SR; s.lp += (nz() - s.lp) * 0.2; return ((s.ph / Math.PI) % 2 - 1) * 0.35 * e + s.lp * 0.35 * e + ring(t, [410, 690], 0.05) * 0.5; });
    yield this.make('whoosh', 0.5, (t, s) => { const e = Math.sin(Math.min(1, t / 0.42) * Math.PI); s.lp += (nz() - s.lp) * (0.04 + 0.2 * e); s.lp2 += (s.lp - s.lp2) * 0.03; return (s.lp - s.lp2) * e * e; });
    yield this.make('blast', 0.8, (t, s) => { s.ph += TAU * (110 + 900 * Math.exp(-t * 9)) / SR; s.lp += (nz() - s.lp) * 0.3; return (Math.sin(s.ph) + 0.4 * Math.sin(s.ph * 1.503)) * env(t, 0.004, 0.17) + s.lp * env(t, 0.002, 0.1); });
    yield this.make('charge', 0.6, (t, s) => { s.ph += TAU * (180 + 900 * t) / SR; return (Math.sin(s.ph) * 0.6 + Math.sin(s.ph * 2.01) * 0.25) * Math.min(1, t * 4) * Math.min(1, (0.6 - t) * 14); });
    yield this.make('shield', 0.6, (t, s) => { s.ph += TAU * (520 - 330 * Math.min(1, t * 2.2)) / SR; return (Math.sin(s.ph) + Math.sin(s.ph * 1.5) * 0.5) * env(t, 0.004, 0.16) + ring(t, [1480, 2217], 0.12) * 0.25; });
    yield this.make('parry', 0.9, (t) => ring(t, [880, 1320, 1760, 2640, 3520], 0.36) * env(t, 0.002, 0.4) + nz() * env(t, 0.001, 0.015));
    yield this.make('zap', 0.45, (t, s, i) => { if (i % 37 === 0) s.lp = nz(); s.ph += TAU * (90 + 60 * s.lp) / SR; return (Math.sign(Math.sin(s.ph)) * 0.5 + s.lp * 0.7) * env(t, 0.004, 0.15); });
    yield this.make('beam', 2.4, (t, s) => { s.ph += TAU * (66 + 3 * Math.sin(t * 40)) / SR; s.ph2 += TAU * 198.7 / SR; s.lp += (nz() - s.lp) * 0.25; return (Math.tanh(Math.sin(s.ph) * 3) * 0.6 + Math.sin(s.ph2) * 0.3 + s.lp * 0.6) * Math.min(1, t * 9) * Math.min(1, (2.4 - t) * 4); });
    yield this.make('alarm', 0.36, (t) => Math.tanh(Math.sin(TAU * (t < 0.17 ? 740 : 588) * t) * 2) * Math.min(1, t * 60) * Math.min(1, (0.36 - t) * 26) * 0.5);
    yield this.make('click', 0.12, (t) => ring(t, [1200, 1810], 0.025) + nz() * env(t, 0.0005, 0.004));
    yield this.make('good', 0.6, (t) => [523.25, 659.25, 783.99].reduce((a, f, i) => a + (t > i * 0.075 ? Math.sin(TAU * f * (t - i * 0.075)) * Math.exp(-(t - i * 0.075) / 0.15) : 0), 0));
    yield this.make('horn', 1.8, (t, s) => { s.ph += TAU * 73.4 / SR; s.ph2 += TAU * 110.3 / SR; const v = Math.tanh((Math.sin(s.ph) + Math.sin(s.ph * 2.004) * 0.6 + Math.sin(s.ph2) * 0.8) * 2.2); s.lp += (v - s.lp) * 0.16; return s.lp * Math.min(1, t * 14) * Math.min(1, (1.8 - t) * 2.4); });
    yield this.make('rain', 3, (t, s) => { s.lp += (nz() - s.lp) * 0.5; s.lp2 += (s.lp - s.lp2) * 0.06; const f = Math.min(1, t * 8, (3 - t) * 8); return (s.lp - s.lp2) * (0.4 + 0.6 * f) + (Math.random() < 0.0006 ? nz() * 1.5 : 0); });
    yield this.make('hum', 2, (t) => Math.sin(TAU * 55 * t) + Math.sin(TAU * 82.5 * t) * 0.5 + Math.sin(TAU * 110 * t) * 0.35 * (1 + Math.sin(TAU * 2 * t)));
    // Four bars at 104 BPM: kick, metal hits, hats and a grinding bass
    const beat = 60 / 104, len = beat * 16, kick = [0, 1.5, 2.75, 4, 5.5, 6.5, 8, 9.5, 10.75, 12, 13.5, 14.5, 15.25], snare = [1, 3, 5, 7, 9, 11, 13, 15], bass = [36.7, 36.7, 43.65, 36.7, 36.7, 36.7, 49, 46.25];
    yield this.make('music', len, (t, s) => {
      const b = t / beat; let v = 0;
      for (const k of kick) { const d = (b - k) * beat; if (d >= 0 && d < 0.3) v += Math.sin(TAU * (48 * d + 5.2 * (1 - Math.exp(-d * 34)))) * Math.exp(-d / 0.09) * 0.95; }
      for (const k of snare) { const d = (b - k) * beat; if (d >= 0 && d < 0.3) v += (nz() * Math.exp(-d / 0.05) * 0.4 + ring(d, [331, 517, 911], 0.1) * 0.1); }
      const h = (b * 4) % 1 * beat / 4; v += nz() * Math.exp(-h / 0.011) * (Math.floor(b * 4) % 4 === 2 ? 0.2 : 0.08);
      const f = bass[Math.floor(b / 2) % 8]; s.ph += TAU * f / SR; const gate = Math.max(0, 1 - ((b * 2) % 1) * 1.15);
      const raw = Math.tanh(Math.sin(s.ph) * 2.4 + Math.sin(s.ph * 2.01) * 1.4) * gate; s.lp += (raw - s.lp) * 0.09; return v + s.lp * 0.6;
    });
  }

  loop(name, gain, pos = null, bus = this.master) {
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = this.buf[name]; s.loop = true; g.gain.value = gain; s.connect(g);
    pos ? g.connect(this.panner(pos)) : g.connect(bus); s.start(); return g;
  }
  panner(p) {
    const n = this.ctx.createPanner(); n.panningModel = 'equalpower'; n.distanceModel = 'inverse'; n.refDistance = 4; n.rolloffFactor = 0.7;
    n.positionX.value = p[0]; n.positionY.value = p[1]; n.positionZ.value = p[2]; n.connect(this.master); return n;
  }
  /** pos: position relative to the pilot. */
  play(name, { gain = 1, rate = 1, pos = null, vary = 0.06 } = {}) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = this.buf[name]; s.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary); g.gain.value = gain;
    s.connect(g).connect(pos ? this.panner([pos.x, pos.y, pos.z]) : this.master); s.start();
  }
  setServo(i, speed) {
    if (!this.servo) return; const v = this.servo[i], t = this.ctx.currentTime, k = Math.min(1, speed / 9);
    v.g.gain.setTargetAtTime(k * 0.085, t, 0.04); v.o.frequency.setTargetAtTime(58 + k * 150, t, 0.05); v.f.frequency.setTargetAtTime(300 + k * 1100, t, 0.05);
  }
  setMusic(v = this.level || 0) { this.level = v; if (this.musicBus) this.musicBus.gain.setTargetAtTime(this.musicOn === false ? 0 : v, this.ctx.currentTime, 0.6); }
  /** The cockpit's music switch. */
  setMusicOn(on) { this.musicOn = on; this.setMusic(); }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.05); }
  suspend() { this.ctx?.suspend(); }
  resume() { this.ctx?.resume(); }
}
