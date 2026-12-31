// WebAudio-only soundscape. No files, no speech synthesis: filtered-noise ice
// rumble, synthesized stone clacks, sweeping swish tied to intensity, whistle/
// formant skip callouts, crowd swell, arena ambience and sparse title piano.
import { clamp } from './config.js';
import { RNG } from './rng.js';

const MUSIC_NOTES = [
  146.83, 174.61, 220.0, 261.63, 293.66, 329.63, 349.23, 392.0, 440.0, 523.25, 587.33,
];
const MUSIC_SEQUENCE = [0, 2, 4, 3, 5, 7, 6, 4, 8, 7, 5, 3, 2, 4, 6, 9, 8, 7, 4, 2];

export class ArenaAudio {
  constructor() {
    this.ctx = null;
    this.initialized = false;
    this.failed = false;
    this.muted = false;
    this.rumbleTarget = 0;
    this.rumbleFreq = 0;
    this.sweepTarget = 0;
    this.musicActive = false;
    this.musicTimer = 0.2;
    this.musicStep = 0;
    this.rng = new RNG(7391);
    this.lastClack = 0;
    this.lastCallout = 0;
  }

  init() {
    if (this.initialized || this.failed) return this.initialized;
    try {
      const AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
      if (!AC) { this.failed = true; return false; }
      this.ctx = new AC();
      const ctx = this.ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.82;
      this.master.connect(ctx.destination);

      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = 0.9;
      this.sfxBus.connect(this.master);

      this.ambienceGain = ctx.createGain();
      this.ambienceGain.gain.value = 0.018;
      this.ambienceGain.connect(this.master);

      this.musicFilter = ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.value = 1900;
      this.musicFilter.Q.value = 0.5;
      this.musicGain = ctx.createGain();
      this.musicGain.gain.value = 0.6;
      this.musicFilter.connect(this.musicGain);
      this.musicGain.connect(this.master);

      this.noiseBuffer = this.makeNoiseBuffer(2.5);
      this.buildAmbience();
      this.buildRumble();
      this.buildSweepLoop();
      this.initialized = true;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return true;
    } catch (_) {
      this.failed = true;
      this.ctx = null;
      return false;
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  makeNoiseBuffer(seconds) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.52 + white * 0.48;
      data[i] = last * 0.88 + white * 0.12;
    }
    return buf;
  }

  buildAmbience() {
    const ctx = this.ctx;
    // Soft arena air / crowd murmur.
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 280;
    lp.Q.value = 0.35;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 65;
    src.connect(hp);
    hp.connect(lp);
    lp.connect(this.ambienceGain);
    src.start();

    // Very quiet rink hum with slow movement.
    const hum = ctx.createOscillator();
    hum.type = 'sine';
    hum.frequency.value = 54;
    const humGain = ctx.createGain();
    humGain.gain.value = 0.13;
    hum.connect(humGain);
    humGain.connect(this.ambienceGain);
    hum.start();
    this.ambienceHum = humGain;
  }

  buildRumble() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 210;
    lp.Q.value = 0.8;
    const bp = ctx.createBiquadFilter();
    bp.type = 'peaking';
    bp.frequency.value = 115;
    bp.Q.value = 1.1;
    bp.gain.value = 5;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(lp);
    lp.connect(bp);
    bp.connect(gain);
    gain.connect(this.master);
    src.start();
    this.rumble = { src, lp, bp, gain };
  }

  buildSweepLoop() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    src.playbackRate.value = 1.35;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 480;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1150;
    bp.Q.value = 0.62;
    const vca = ctx.createGain();
    vca.gain.value = 0.58;
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 6.6;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 0.28;
    lfo.connect(lfoDepth);
    lfoDepth.connect(vca.gain);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(hp);
    hp.connect(bp);
    bp.connect(vca);
    vca.connect(gain);
    gain.connect(this.master);
    src.start();
    lfo.start();
    this.sweep = { src, hp, bp, vca, lfo, gain };
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(this.muted ? 0 : 0.82, now, 0.035);
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  update(dt, state) {
    if (!this.initialized || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const title = state.screen === 'title';
    // Ambience stays under every scene; title raises it a touch.
    const ambTarget = title ? 0.022 : 0.015;
    this.ambienceGain.gain.setTargetAtTime(ambTarget, now, 0.4);

    // Rumble and sweep loops eased toward their targets.
    if (this.rumble) {
      this.rumble.gain.gain.setTargetAtTime(this.rumbleTarget, now, 0.04);
      const freq = 150 + this.rumbleFreq * 240;
      this.rumble.lp.frequency.setTargetAtTime(freq, now, 0.06);
    }
    if (this.sweep) {
      this.sweep.gain.gain.setTargetAtTime(this.sweepTarget * 0.22, now, 0.045);
      this.sweep.bp.frequency.setTargetAtTime(780 + this.sweepTarget * 1250, now, 0.06);
      this.sweep.lfo.frequency.setTargetAtTime(5.8 + this.sweepTarget * 4.0, now, 0.08);
    }

    // Sparse piano-ish music loop on the title screen.
    this.musicActive = title;
    if (title) {
      this.musicTimer -= dt;
      if (this.musicTimer <= 0) {
        const delay = 0.02;
        const noteIndex = MUSIC_SEQUENCE[this.musicStep % MUSIC_SEQUENCE.length];
        const freq = MUSIC_NOTES[noteIndex % MUSIC_NOTES.length];
        const dur = this.rng.range(1.5, 2.8);
        this.playPiano(freq, delay, dur, this.rng.range(0.10, 0.16));
        if (this.musicStep % 4 === 0) {
          this.playPiano(freq * 0.5, delay, dur * 1.15, 0.075);
        }
        if (this.musicStep % 7 === 3) {
          this.playPiano(freq * 1.5, delay + 0.16, dur * 0.9, 0.055);
        }
        this.musicStep++;
        this.musicTimer = this.rng.range(0.52, 1.12);
      }
    } else {
      this.musicTimer = Math.max(this.musicTimer, 0.14);
    }
  }

  playPiano(freq, delay, dur, vol) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + delay;
    const partials = [
      { mul: 1, type: 'sine', v: 1 },
      { mul: 2.002, type: 'triangle', v: 0.32 },
      { mul: 3.01, type: 'sine', v: 0.11 },
    ];
    for (const p of partials) {
      const osc = ctx.createOscillator();
      osc.type = p.type;
      osc.frequency.value = freq * p.mul;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol * p.v, now + 0.022);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(g);
      g.connect(this.musicFilter);
      osc.start(now);
      osc.stop(now + dur + 0.08);
    }
  }

  setRumble(speedNorm, sweeping = false) {
    this.rumbleFreq = clamp(speedNorm, 0, 1.25);
    this.rumbleTarget = clamp(speedNorm, 0, 1.25) * (sweeping ? 0.16 : 0.21);
  }

  stopRumble() {
    this.rumbleTarget = 0;
  }

  setSweep(intensity) {
    this.sweepTarget = clamp(intensity, 0, 1);
  }

  stopSweep() {
    this.sweepTarget = 0;
  }

  clack(impact = 100, pan = 0) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    if (now - this.lastClack < 0.012) return;
    this.lastClack = now;
    const energy = clamp(impact / 260, 0.08, 1.15);
    let out = this.sfxBus;
    if (typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      p.connect(this.sfxBus);
      out = p;
    }
    // Noise knock.
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 0.9 + energy * 0.8;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 850 + energy * 1200;
    bp.Q.value = 1.4;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now);
    ng.gain.linearRampToValueAtTime(0.42 * energy, now + 0.004);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.085 + energy * 0.06);
    src.connect(bp); bp.connect(ng); ng.connect(out);
    src.start(now, this.rng.range(0, 1.3), 0.22);

    // Granite body "tock".
    for (const [mul, vol, decay] of [[1, 0.32, 0.12], [1.86, 0.17, 0.075], [2.94, 0.07, 0.05]]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      const f0 = (250 + energy * 190) * mul;
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(80, f0 * 0.55), now + decay);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol * energy, now + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, now + decay);
      osc.connect(g); g.connect(out);
      osc.start(now);
      osc.stop(now + decay + 0.03);
    }
  }

  blip(freq, delay, dur, gainValue, type = 'triangle', dest = null) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainValue, now + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(dest || this.sfxBus);
    osc.start(now);
    osc.stop(now + dur + 0.04);
  }

  callout(kind = 'hurry') {
    if (!this.initialized || !this.ctx || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    if (now - this.lastCallout < 0.35) return;
    this.lastCallout = now;
    const seqs = {
      hurry: [[640, 0, 0.10], [820, 0.105, 0.11], [730, 0.22, 0.14]],
      sweep: [[700, 0, 0.08], [880, 0.09, 0.08], [700, 0.18, 0.08], [920, 0.27, 0.10]],
      whoa: [[760, 0, 0.12], [430, 0.125, 0.22]],
      right: [[530, 0, 0.11], [660, 0.11, 0.15]],
      great: [[440, 0, 0.09], [554, 0.09, 0.09], [659, 0.18, 0.20]],
      made: [[440, 0, 0.08], [554, 0.08, 0.08], [659, 0.16, 0.18]],
      miss: [[360, 0, 0.14], [270, 0.14, 0.18]],
    };
    const notes = seqs[kind] || seqs.hurry;
    // Formant-filtered saw gives a voice-like call without speech synthesis.
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = kind === 'whoa' ? 760 : 1080;
    bp.Q.value = 1.8;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1900;
    const out = ctx.createGain();
    out.gain.value = 0.17;
    bp.connect(lp); lp.connect(out); out.connect(this.sfxBus);
    for (let i = 0; i < notes.length; i++) {
      const [freq, delay, dur] = notes[i];
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      const t0 = now + delay;
      const f2 = notes[i + 1] ? notes[i + 1][0] : freq * 0.84;
      osc.frequency.setValueAtTime(freq, t0);
      osc.frequency.linearRampToValueAtTime(freq * 1.04, t0 + dur * 0.35);
      osc.frequency.exponentialRampToValueAtTime(Math.max(160, f2 * 0.82), t0 + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.75, t0 + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g); g.connect(bp);
      osc.start(t0);
      osc.stop(t0 + dur + 0.04);
    }
    // Breathy whistle layer at the start.
    const wh = ctx.createOscillator();
    wh.type = 'sine';
    wh.frequency.setValueAtTime(notes[0][0] * 1.45, now);
    wh.frequency.linearRampToValueAtTime(notes[0][0] * 1.7, now + 0.09);
    const wg = ctx.createGain();
    wg.gain.setValueAtTime(0.0001, now);
    wg.gain.linearRampToValueAtTime(0.055, now + 0.015);
    wg.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
    wh.connect(wg); wg.connect(this.sfxBus);
    wh.start(now); wh.stop(now + 0.17);
  }

  cheer(points = 1, team = 'red') {
    if (!this.initialized || !this.ctx || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const energy = clamp(0.42 + points * 0.16, 0.45, 1.0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    src.playbackRate.value = 0.92;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 720;
    bp.Q.value = 0.55;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.27 * energy, now + 0.28);
    g.gain.setValueAtTime(0.30 * energy, now + 0.65);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 2.7);
    src.connect(bp); bp.connect(lp); lp.connect(g); g.connect(this.sfxBus);
    src.start(now);
    src.stop(now + 2.85);

    // Second, airier layer for the upper stands.
    const src2 = ctx.createBufferSource();
    src2.buffer = this.noiseBuffer;
    src2.loop = true;
    src2.playbackRate.value = 1.32;
    const bp2 = ctx.createBiquadFilter();
    bp2.type = 'bandpass';
    bp2.frequency.value = 1650;
    bp2.Q.value = 0.7;
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.0001, now);
    g2.gain.linearRampToValueAtTime(0.10 * energy, now + 0.34);
    g2.gain.exponentialRampToValueAtTime(0.0001, now + 2.3);
    src2.connect(bp2); bp2.connect(g2); g2.connect(this.sfxBus);
    src2.start(now);
    src2.stop(now + 2.45);

    // Warm arena bell arpeggio on a scoring end.
    const base = team === 'red' ? 392 : 440;
    const notes = [base * 1.5, base * 1.875, base * 2.25];
    notes.forEach((f, i) => this.blip(f, 0.12 + i * 0.13, 0.58, 0.085, 'sine'));
  }

  fanfare(winner = 'red') {
    if (!this.initialized || !this.ctx || this.muted) return;
    const base = winner === 'red' ? 293.66 : 329.63;
    const seq = [1, 1.25, 1.5, 2, 1.5, 2, 2.25];
    seq.forEach((m, i) => this.blip(base * m, 0.12 + i * 0.14, 0.65, 0.11, 'triangle'));
  }

  uiClick() {
    if (!this.initialized || !this.ctx || this.muted) return;
    this.blip(620, 0, 0.055, 0.08, 'triangle');
  }

  whoosh() {
    if (!this.initialized || !this.ctx || this.muted) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(340, now);
    bp.frequency.exponentialRampToValueAtTime(1400, now + 0.22);
    bp.Q.value = 0.9;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.13, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    src.connect(bp); bp.connect(g); g.connect(this.sfxBus);
    src.start(now, 0.2, 0.34);
  }
}
