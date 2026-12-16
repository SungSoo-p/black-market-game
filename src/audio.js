// Web Audio 합성음. 외부 파일 없음.
let ctx = null, master = null, drone = null, muted = false;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC(); master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
  return ctx;
}
export function initAudio() { const c = ensure(); if (c && c.state === 'suspended') c.resume(); startDrone(); }
export const isMuted = () => muted;
export function setMuted(v) { muted = v; if (master) master.gain.value = v ? 0 : 0.8; }
export function suspendAudio(on) { if (ctx) (on ? ctx.suspend() : ctx.resume()); }

function env(g, t, a, peak, d) {
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}
function tone(type, f0, f1, dur, vol, delay = 0) {
  if (!ensure()) return;
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  env(g, t, 0.01, vol, dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, vol, lp, delay = 0) {
  if (!ensure()) return;
  const t = ctx.currentTime + delay, n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = buf; f.type = 'lowpass'; f.frequency.value = lp; env(g, t, 0.005, vol, dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t);
}

export function drum(v = 1) {
  [0, 0.28, 0.56].forEach((d, i) => {
    const k = [0.9, 0.7, 0.6][i] * v;
    tone('sine', 110, 40, 0.5, k, d); tone('triangle', 240, 90, 0.3, 0.5 * k, d); noise(0.08, 0.5 * k, 1800, d);
  });
}
export function rattle() { for (let i = 0; i < 5; i++) { noise(0.05, 0.35, 2600, i * 0.09); tone('square', 520 + i * 40, 300, 0.04, 0.06, i * 0.09); } } // 손잡이 덜컥덜컥
export function bang() { noise(0.6, 1, 3000); tone('sawtooth', 90, 30, 0.7, 0.9); tone('square', 160, 50, 0.4, 0.5); noise(0.3, 0.8, 600, 0.05); } // 철문이 벌컥 열림
export function creak() { tone('sawtooth', 140, 260, 1.4, 0.12); tone('sine', 300, 180, 1.2, 0.1, 0.2); } // 천천히 열리는 문
export function knock() { for (let i = 0; i < 3; i++) { noise(0.09, 0.8, 900, i * 0.22); tone('square', 180, 90, 0.08, 0.25, i * 0.22); } }
export function step(v = 1) { noise(0.12, 0.5 * v, 300); tone('sine', 70, 40, 0.15, 0.4 * v); }
export function hideSound() { noise(0.25, 0.4, 600); tone('sine', 220, 110, 0.3, 0.2); }
export function warnSound() { tone('sawtooth', 440, 440, 0.18, 0.2); tone('sawtooth', 330, 330, 0.18, 0.2, 0.22); }
export function scream() { noise(1.6, 0.9, 6000); tone('sawtooth', 900, 120, 1.4, 0.5); tone('square', 1400, 200, 1.2, 0.3); }
export function winSound() { [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.5, 0.25, i * 0.14)); }
export function loseSound() { tone('sine', 220, 55, 1.2, 0.5); }

// 위험도에 비례하는 저음 드론
function startDrone() {
  if (drone || !ensure()) return;
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = 65; g.gain.value = 0;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 320;
  o.connect(f); f.connect(g); g.connect(master); o.start(); drone = g;
}
export function setDrone(level) { if (drone) drone.gain.setTargetAtTime(Math.max(0, Math.min(1, level)) * 0.5, ctx.currentTime, 0.4); }

// UI 피드백음: 소리가 켜져 있다는 걸 바로 알 수 있게
export function startSound() { tone('triangle', 330, 330, 0.18, 0.25); tone('triangle', 495, 495, 0.25, 0.25, 0.14); }
export function blip(kind) {
  if (kind === 'buy') tone('square', 660, 990, 0.09, 0.14);
  else if (kind === 'sell') tone('square', 880, 440, 0.09, 0.14);
  else tone('sawtooth', 160, 110, 0.15, 0.18);
}
export function staticBurst() { noise(0.18, 0.5, 9000); }
