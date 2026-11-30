// 原创合成音效（WebAudio 实时合成，无音频素材）。首次用户点击后 unlock()。
export class Sfx {
  constructor() { this.ctx = null; this.muted = localStorage.getItem('ba_muted') === '1'; this.last = {}; }
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.35; this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 0.5;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
  setMuted(m) { this.muted = m; localStorage.setItem('ba_muted', m ? '1' : '0'); }
  tone(type, f0, f1, dur, vol, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
  }
  noiseHit(dur, vol, freq = 1200, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(100, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + dur);
  }
  play(name, vol = 1) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = performance.now();
    if (now - (this.last[name] || 0) < 40) return; // 同名音效限流
    this.last[name] = now;
    const v = vol;
    switch (name) {
      case 'shoot_pellet': this.noiseHit(0.12, 0.5 * v, 2500); this.tone('square', 220, 90, 0.08, 0.15 * v); break;
      case 'shoot_bolt': this.tone('sawtooth', 1400, 300, 0.15, 0.18 * v); break;
      case 'shoot_bomb': this.tone('sine', 300, 600, 0.15, 0.25 * v); break;
      case 'shoot_shard': this.noiseHit(0.1, 0.4 * v, 900); break;
      case 'shoot_orb': this.tone('triangle', 700, 1100, 0.1, 0.2 * v); break;
      case 'shoot_blade': this.tone('triangle', 500, 900, 0.12, 0.16 * v); this.noiseHit(0.08, 0.15 * v, 3000); break;
      case 'shoot_slash': this.noiseHit(0.1, 0.45 * v, 4000); this.tone('sawtooth', 900, 300, 0.08, 0.1 * v); break;
      case 'shoot_ice': this.tone('sine', 1800, 1200, 0.1, 0.14 * v); this.tone('triangle', 2400, 1600, 0.08, 0.08 * v, 0.03); break;
      case 'freeze': this.tone('sine', 2000, 600, 0.35, 0.2 * v); this.noiseHit(0.3, 0.2 * v, 5000); break;
      case 'cloak': this.tone('sine', 600, 200, 0.3, 0.18 * v); break;
      case 'catch': this.tone('triangle', 1000, 1300, 0.04, 0.1 * v); break;
      case 'shoot_kick': this.tone('sine', 160, 60, 0.12, 0.35 * v); this.noiseHit(0.06, 0.3 * v, 1500); break;
      case 'super': this.tone('sawtooth', 200, 900, 0.3, 0.2 * v); this.tone('square', 400, 1600, 0.25, 0.1 * v, 0.05); break;
      case 'hit': this.tone('square', 900, 600, 0.05, 0.12 * v); break;
      case 'hurt': this.tone('square', 180, 90, 0.12, 0.2 * v); break;
      case 'explode': this.noiseHit(0.45, 0.8 * v, 900); this.tone('sine', 120, 40, 0.4, 0.4 * v); break;
      case 'break': this.noiseHit(0.25, 0.5 * v, 1800); break;
      case 'gem': this.tone('triangle', 1200, 1800, 0.08, 0.2 * v); this.tone('triangle', 1600, 2400, 0.1, 0.18 * v, 0.06); break;
      case 'cube': this.tone('sine', 500, 1500, 0.2, 0.25 * v); break;
      case 'ko': this.tone('square', 600, 150, 0.3, 0.15 * v); break;
      case 'lose_life': this.tone('sawtooth', 400, 60, 0.6, 0.2 * v); break;
      case 'alert': this.tone('square', 880, 880, 0.1, 0.15 * v); this.tone('square', 880, 880, 0.1, 0.15 * v, 0.15); break;
      case 'ready': [660, 880, 1320].forEach((f, i) => this.tone('triangle', f, f * 1.02, 0.12, 0.2 * v, i * 0.07)); break;
      case 'empty': this.tone('square', 160, 140, 0.05, 0.12 * v); this.tone('square', 160, 140, 0.05, 0.1 * v, 0.07); break;
      case 'click': this.tone('triangle', 600, 900, 0.05, 0.15 * v); break;
      case 'win': [523, 659, 784, 1046].forEach((f, i) => this.tone('triangle', f, f, 0.2, 0.25 * v, i * 0.12)); break;
      case 'lose': [392, 330, 262].forEach((f, i) => this.tone('triangle', f, f * 0.98, 0.3, 0.25 * v, i * 0.18)); break;
    }
  }
}
