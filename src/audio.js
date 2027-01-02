// Web Audio 합성음 (노크·문 소리·점프 스케어 비명·방망이·사물함 벌컥·은신 중 발소리만 내장 mp3). 배경음악은 게임 루프가 부르는 audioTick()으로 예약한다(별도 타이머 없음).
import { KNOCK_B64 } from './knockSample.js';
import { HANDLE_B64, SLAM_B64, LEAVE_B64 } from './doorSamples.js';
import { SCREAM_B64 } from './screamSample.js';
import { STEPS_B64 } from './stepsSample.js';
import { BAT_B64 } from './batSample.js';
import { LOCKER_B64 } from './lockerSample.js';
let A = null, out = null, fxOut = null, musicOut = null, rev = null, revBuf = null, mrev = null, WN = null, BN = null, muted = false, musicMuted = false, fxVol = 1, musicVol = 1;
// 음량(0~1)은 귀에 고르게 들리도록 제곱해서 게인에 쓴다. 음소거면 0
const fxGain = () => muted ? 0 : fxVol * fxVol, musicGain = () => musicMuted || hush ? 0 : musicVol * musicVol;
// 정적: 배경음악을 울림까지 한 번에 끊고(약 0.1초), 풀리면 천천히 되돌린다. 음소거·음량 설정과는 별개
let hush = false;
const knocksOn = new Set(); // 재생 중인 노크 녹음(파일이 길어 여러 개가 겹친다)
export function setHush(v) {
  if (v === hush) return; hush = v; if (!musicOut) return;
  const g = musicOut.gain, t = A.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.setTargetAtTime(musicGain(), t, v ? 0.03 : 0.8);
  if (v) stopKnocks(); // 긴 노크 녹음의 끝부분이 정적에 걸치지 않게
}
function stopKnocks() { const t = A.currentTime; for (const k of knocksOn) { k.g.gain.setTargetAtTime(0, t, 0.03); try { k.s.stop(t + 0.3); } catch (e) { /* 이미 멈춤 */ } } }
const busCache = {};
const ok = () => !!A;

// 녹음 효과음(mp3, base64 내장): 처음 오디오를 켤 때 한 번 디코드한다. 아직 준비 안 됐거나 실패하면 합성음이 대신 난다.
const SAMPLE_SRC = { knock: KNOCK_B64, handle: HANDLE_B64, slam: SLAM_B64, leave: LEAVE_B64, scream: SCREAM_B64, steps: STEPS_B64, bat: BAT_B64, locker: LOCKER_B64 };
const SAMPLE_GAIN = { knock: 1.3, handle: 2.8, slam: 0.9, leave: 1.1, scream: 1.6, steps: 2.2, bat: 1.4, locker: 1.4 };   // 파일별 음량 배수(너무 크거나 작으면 이 값만 바꾼다)
const smp = {};
let samplesTried = false;
function loadSamples() {
  if (samplesTried || !A) return; samplesTried = true;
  for (const [k, b64] of Object.entries(SAMPLE_SRC)) {
    try {
      const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      const p = A.decodeAudioData(u8.buffer, (b) => { smp[k] = b; }, () => {}); if (p && p.catch) p.catch(() => {});
    } catch (e) { /* 합성음 사용 */ }
  }
}
export const hasSample = (k) => !!smp[k];
function playSample(k, side, from = 0, v = 1) {   // 문 쪽 방향(doorBus)으로 재생한다(from: 녹음의 이 초부터, v: 음량 배수). 버퍼가 없으면 null
  if (!smp[k]) return null;
  const s = A.createBufferSource(), g = A.createGain(); s.buffer = smp[k]; g.gain.value = SAMPLE_GAIN[k] * v;
  s.connect(g).connect(doorBus(side)); s.start(now(), from); return { s, g };
}
function ensure() {
  if (A) return A;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  A = new AC();
  const comp = A.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
  out = A.createGain(); out.gain.value = 0.8; out.connect(comp).connect(A.destination);
  // 효과음과 배경음악은 각자 출력·잔향을 따로 가져 따로 끌 수 있다
  musicOut = A.createGain(); musicOut.gain.value = musicGain(); musicOut.connect(out);
  const buf = revBuf = ir(3.4, 2.4); fxChain();
  mrev = A.createConvolver(); mrev.buffer = buf; const mg = A.createGain(); mg.gain.value = 0.6; mrev.connect(mg).connect(musicOut);
  loadSamples();
  return A;
}
function fxChain() {   // 효과음의 출력과 잔향
  fxOut = A.createGain(); fxOut.gain.value = fxGain(); fxOut.connect(out);
  rev = A.createConvolver(); rev.buffer = revBuf; const g = A.createGain(); g.gain.value = 0.6; rev.connect(g).connect(fxOut);
}
// 장면이 통째로 바뀔 때(메인 메뉴로, 엔딩 뒤 새 밤) 앞 장면의 효과음을 걷는다: 울리던 것도 예약해 둔 것도 함께 사라지고, 다음 소리는 새 길로 나간다
export function cutFx() {
  if (!A) return; const old = fxOut;
  if (A.state === 'running') old.gain.setTargetAtTime(0, A.currentTime, 0.04); else old.gain.value = 0;   // 일시정지로 멈춰 있었으면 풀리는 순간에도 새지 않게 바로
  setTimeout(() => old.disconnect(), 500);
  for (const k in busCache) delete busCache[k];
  ringOut = lineOut = null; roomIn = handleNow = null; doorPan = {}; knocksOn.clear(); fxChain();
}
const wake = () => { const p = A.resume(); if (p && p.catch) p.catch(() => { /* 다음에 누를 때 다시 시도한다(main.js) */ }); };
export function initAudio() { if (ensure() && A.state !== 'running') wake(); }
export const isMuted = () => muted;
export const audioOn = () => !!A && A.state === 'running';
export function setMuted(v) { muted = v; if (fxOut) fxOut.gain.value = fxGain(); }
export const isMusicMuted = () => musicMuted;
export function setMusicMuted(v) { musicMuted = v; if (musicOut) musicOut.gain.value = musicGain(); }
const clamp01 = (v) => Math.min(1, Math.max(0, Number(v) || 0));
export const fxVolume = () => fxVol;
export function setFxVolume(v) { fxVol = clamp01(v); if (fxOut) fxOut.gain.value = fxGain(); }
export const musicVolume = () => musicVol;
export function setMusicVolume(v) { musicVol = clamp01(v); if (musicOut) musicOut.gain.value = musicGain(); }
export function suspendAudio(on) { if (A) { if (on) A.suspend(); else wake(); } }

// ── 재료
function ir(sec, decay) {
  const n = A.sampleRate * sec, b = A.createBuffer(2, n, A.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); }
  return b;
}
function white() {
  if (WN) return WN; const n = A.sampleRate * 2; WN = A.createBuffer(1, n, A.sampleRate);
  const d = WN.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; return WN;
}
function brown() {
  if (BN) return BN; const n = A.sampleRate * 2; BN = A.createBuffer(1, n, A.sampleRate);
  const d = BN.getChannelData(0); let l = 0; for (let i = 0; i < n; i++) { l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = l * 3.5; } return BN;
}
const now = () => A.currentTime;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
function sfx(wet = 0.25) {
  const k = wet.toFixed(2); if (busCache[k]) return busCache[k];
  const g = A.createGain(); g.connect(fxOut);
  if (wet) { const s = A.createGain(); s.gain.value = wet; g.connect(s).connect(rev); }
  return (busCache[k] = g);
}
function curve(k) { const c = new Float32Array(1024); for (let i = 0; i < 1024; i++) c[i] = Math.tanh(k * (i / 511.5 - 1)); return c; }

function O(type, f, t0, dur, vol, o = {}) {
  const t = now() + t0, os = A.createOscillator(), g = A.createGain();
  os.type = type; os.frequency.setValueAtTime(f, t);
  if (o.to) os.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide || dur));
  if (o.detune) os.detune.value = o.detune;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (o.a || 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let n = os;
  if (o.lp) { const fl = A.createBiquadFilter(); fl.frequency.value = o.lp; n.connect(fl); n = fl; }
  if (o.bp) { const fl = A.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = o.bp; fl.Q.value = o.q || 4; n.connect(fl); n = fl; }
  n.connect(g).connect(o.dest || sfx(o.wet ?? 0.25)); os.start(t); os.stop(t + dur + 0.05);
}
function N(t0, dur, vol, o = {}) {
  const t = now() + t0, s = A.createBufferSource(); s.buffer = o.brown ? brown() : white(); s.loop = true;
  const f = A.createBiquadFilter(); f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f || 1000, t);
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur); f.Q.value = o.q ?? 1;
  const g = A.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (o.a || 0.003)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(o.dest || sfx(o.wet ?? 0.25)); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
}
function metal(t0, f, vol, dur = 1.2, o = {}) { [1, 2.76, 5.4, 8.93, 13.3].forEach((r, i) => O('sine', f * r, t0, dur / (1 + i * 0.6), vol / (1 + i * 0.8), o)); }
function wood(t0, vol = 1, p = 1, o = {}) {
  O('sine', 200 * p, t0, 0.3, 0.9 * vol, { to: 105 * p, glide: 0.14, ...o });
  O('triangle', 470 * p, t0, 0.09, 0.35 * vol, { to: 300 * p, ...o });
  N(t0, 0.05, 0.5 * vol, { f: 1100 * p, q: 2.5, ...o });
}
function piano(t0, f, vol, dest, dur = 4) {
  O('triangle', f, t0, dur, vol, { dest, lp: 1800 }); O('sine', f * 2.003, t0, dur * 0.6, vol * 0.35, { dest }); O('sine', f * 3.01, t0, dur * 0.3, vol * 0.12, { dest });
}

// ── 퉁퉁퉁사후르 목소리 (포먼트 합성)
const VOW = { a: [800, 1150, 2600], u: [330, 780, 2300], eu: [360, 1400, 2500], o: [480, 820, 2700], ng: [260, 1100, 2400], s: [4800, 6500, 8500], t: [1800, 3500, 5000], h: [600, 1400, 2600] };
// seq: [종류, 길이, 포먼트, 음높이배수]  v=유성 w=속삭임 n=잡음자음 r=굴림 x=쉼
function voice(t0, seq, o = {}) {
  const t = now() + t0, pitch = o.pitch || 90;
  const src = A.createOscillator(); src.type = 'sawtooth'; src.frequency.setValueAtTime(pitch, t);
  const jl = A.createOscillator(); jl.frequency.value = 4.7 + Math.random() * 2; const jg = A.createGain(); jg.gain.value = pitch * (o.shake || 0.05); jl.connect(jg).connect(src.frequency);
  const ns = A.createBufferSource(); ns.buffer = white(); ns.loop = true;
  const vg = A.createGain(), ng = A.createGain(); vg.gain.setValueAtTime(0, t); ng.gain.setValueAtTime(0, t);
  const mix = A.createGain(); src.connect(vg).connect(mix); ns.connect(ng).connect(mix);
  let drive = mix;
  if (o.growl) { const ws = A.createWaveShaper(); ws.curve = curve(o.growl); mix.connect(ws); drive = ws; }
  const sum = A.createGain(); sum.gain.setValueAtTime(0.0001, t); sum.gain.exponentialRampToValueAtTime(o.vol || 0.5, t + 0.03);
  const F = [0, 1, 2].map((i) => {
    const f = A.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = [6, 8, 10][i];
    const g = A.createGain(); g.gain.value = [1, 0.6, 0.3][i]; drive.connect(f); f.connect(g).connect(sum); return f;
  });
  sum.connect(o.dest || sfx(o.wet ?? 0.45));
  let tt = t;
  for (const [k, d, ph, pm] of seq) {
    const fm = VOW[ph] || VOW.a;
    F.forEach((f, i) => f.frequency.setTargetAtTime(fm[i], tt, 0.02));
    if (pm) src.frequency.setTargetAtTime(pitch * pm, tt, 0.06);
    const voiced = o.whisper ? 0 : (k === 'v' || k === 'r') ? 1 : 0;
    const noisy = k === 'x' ? 0 : (k === 'n' || k === 'w' || o.whisper) ? (o.noise || 1) : (o.breath ?? 0.06);
    vg.gain.setTargetAtTime(voiced, tt, 0.015); ng.gain.setTargetAtTime(noisy, tt, 0.015);
    if (k === 'r') { vg.gain.setTargetAtTime(0.1, tt + d * 0.35, 0.008); vg.gain.setTargetAtTime(1, tt + d * 0.6, 0.008); }
    tt += d;
  }
  sum.gain.setTargetAtTime(0.0001, tt, 0.08);
  [src, jl, ns].forEach((n) => { n.start(t); n.stop(tt + 0.6); });
}
const SAHUR = [['n', 0.17, 's'], ['v', 0.3, 'a', 1], ['n', 0.11, 'h'], ['v', 0.3, 'u', 0.93], ['r', 0.1, 'eu', 0.9], ['v', 0.6, 'eu', 0.78]];
const TUNG = [['n', 0.03, 't'], ['v', 0.15, 'u'], ['v', 0.2, 'ng', 0.92], ['x', 0.25, 'ng']];

// ── 배경음악: 하나만 재생, 바뀔 때 교차 페이드
let bgm = null;
function mkBgm(name, vol) {
  const g = A.createGain(); g.gain.setValueAtTime(0.0001, now()); g.gain.exponentialRampToValueAtTime(vol * 2.6, now() + 2.5); g.connect(musicOut);
  const w = A.createGain(); w.gain.value = 0.5; g.connect(w).connect(mrev);
  return { name, g, nodes: [], jobs: [] };
}
function stopBgm(b) {
  b.g.gain.cancelScheduledValues(now()); b.g.gain.setTargetAtTime(0.0001, now(), 0.5);
  const t = now() + 3; b.nodes.forEach((n) => { try { n.stop(t); } catch { /* 이미 정지 */ } });
  b.jobs.length = 0;
}
function cont(b, type, f, vol, dest, detune = 0) {
  const o = A.createOscillator(), g = A.createGain(); o.type = type; o.frequency.value = f; o.detune.value = detune; g.gain.value = vol;
  o.connect(g).connect(dest || b.g); o.start(); b.nodes.push(o); return o;
}
function loopNoise(b, vol, type, f, q = 0.7, br = false) {
  const s = A.createBufferSource(); s.buffer = br ? brown() : white(); s.loop = true;
  const fl = A.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const g = A.createGain(); g.gain.value = vol; s.connect(fl).connect(g).connect(b.g); s.start(); b.nodes.push(s);
}
function drone(b, vol, cut = 260, root = 55) {
  const lp = A.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cut; lp.Q.value = 3;
  const g = A.createGain(); g.gain.value = vol; lp.connect(g).connect(b.g);
  const lfo = A.createOscillator(); lfo.frequency.value = 0.06; const lg = A.createGain(); lg.gain.value = cut * 0.45;
  lfo.connect(lg).connect(lp.frequency); lfo.start(); b.nodes.push(lfo);
  [[1, 0], [1, 9], [1.498, -6], [0.75, 4]].forEach(([r, d]) => cont(b, 'sawtooth', root * r, 0.06, lp, d));
}
function hum(b, v) { cont(b, 'sine', 60, v); const lp = A.createBiquadFilter(); lp.frequency.value = 500; lp.connect(b.g); cont(b, 'square', 120, v * 0.4, lp); }
const every = (b, gap, fn) => b.jobs.push({ next: now() + 0.3, gap, fn });

const BGM = {
  title(b) {
    loopNoise(b, 0.02, 'highpass', 6000); hum(b, 0.012); drone(b, 0.35, 180, 41.2);
    const mel = [659.3, 784, 987.8, 880, 784, 740, 659.3, 622.3, 659.3, 0, 493.9, 0];
    let i = 0, loop = 0;
    every(b, () => (i % mel.length === 0 ? 2.2 : 0.55), (t) => {
      const f = mel[i % mel.length]; if (i % mel.length === 0) loop++; i++;
      if (!f) return;
      const ff = f * Math.pow(2, (-(loop % 3) * 18 - rnd(8, 30)) / 1200);   // 늘어진 테이프처럼 음이 처짐
      O('sine', ff, t, 1.8, 0.09, { dest: b.g }); O('sine', ff * 2, t, 0.7, 0.025, { dest: b.g }); O('sine', ff * 4.2, t, 0.15, 0.015, { dest: b.g });
    });
  },
  office(b) {
    drone(b, 0.9); hum(b, 0.012); loopNoise(b, 0.06, 'lowpass', 450, 0.7, true);
    every(b, () => rnd(3, 7), (t) => {
      const f = pick([110, 116.54, 164.81, 174.61, 220, 233.08]);
      piano(t, f, 0.1, b.g); if (Math.random() < 0.4) piano(t + 0.03, f * 1.0595, 0.07, b.g);   // 반음 부딪힘
    });
    every(b, () => rnd(8, 16), (t) => O('sawtooth', rnd(160, 240), t, rnd(1.2, 2.2), 0.025, { to: rnd(250, 330), bp: 900, q: 12, dest: b.g }));
  },
  trade(b) {
    drone(b, 0.5, 200, 55); hum(b, 0.008);
    const dl = A.createDelay(); dl.delayTime.value = 0.45; const fb = A.createGain(); fb.gain.value = 0.35; dl.connect(fb).connect(dl); dl.connect(b.g);
    let k = 0, j = 0;
    every(b, () => 0.5, (t) => {   // 시계 초침 똑-딱 + 맥박 저음
      N(t, 0.025, 0.18, { type: 'highpass', f: k % 2 ? 3200 : 2400, q: 0.7, dest: b.g });
      if (k % 2 === 0) O('sine', 55, t, 0.28, 0.22, { dest: b.g, to: 42 });
      k++;
    });
    const seq = [220, 261.63, 329.63, 349.23, 329.63, 261.63, 246.94, 261.63];
    every(b, () => 0.3, (t) => {
      const f = seq[j % 8] * (Math.floor(j / 16) % 2 ? 0.9439 : 1);   // 두 마디마다 반음 내려가 불안하게
      O('triangle', f, t, 0.45, 0.04, { dest: dl, lp: 1200 }); O('triangle', f, t, 0.45, 0.04, { dest: b.g, lp: 1200 }); j++;
    });
  },
  dawn(b) {
    drone(b, 0.9, 220, 49);
    const cl = A.createBiquadFilter(); cl.type = 'lowpass'; cl.frequency.value = 900; cl.connect(b.g);
    const rising = [196, 207.65, 233.08].map((f) => cont(b, 'sawtooth', f, 0.012, cl));
    every(b, () => 24, (t) => rising.forEach((o) => { o.detune.setValueAtTime(-100, now() + t); o.detune.linearRampToValueAtTime(120, now() + t + 24); }));
    every(b, () => 0.8, (t) => { O('sine', 62, t, 0.16, 0.5, { to: 40, dest: b.g }); O('sine', 55, t + 0.2, 0.2, 0.32, { to: 38, dest: b.g }); });   // 심장 박동
    let k = 0;
    every(b, () => 0.33, (t) => N(t, 0.02, 0.12, { type: 'highpass', f: k++ % 2 ? 3300 : 2600, dest: b.g }));
    every(b, () => rnd(6, 10), (t) => { for (let i = 0; i < 3; i++) wood(t + i * 0.32, 0.22, 0.85, { dest: b.g }); });   // 멀리서 퉁… 퉁… 퉁…
  },
  door(b) {
    const am = A.createGain(); am.gain.value = 0.5; am.connect(b.g);
    const lfo = A.createOscillator(); lfo.frequency.value = 11; const lg = A.createGain(); lg.gain.value = 0.5; lfo.connect(lg).connect(am.gain); lfo.start(); b.nodes.push(lfo);
    const lp = A.createBiquadFilter(); lp.frequency.value = 1800; lp.connect(am);
    [220, 233.08, 246.94, 311.13, 110].forEach((f) => cont(b, 'sawtooth', f, 0.07, lp, rnd(-8, 8)));
    const whg = A.createGain(); whg.gain.value = 0.012; whg.connect(b.g);
    const wh = cont(b, 'sine', 2950, 1, whg); wh.frequency.linearRampToValueAtTime(3400, now() + 20);
    every(b, () => 2.2, (t) => { O('sine', 48, t, 1.3, 0.6, { to: 30, dest: b.g }); N(t, 0.6, 0.25, { brown: true, type: 'lowpass', f: 200, dest: b.g }); });
  },
};
const BGM_VOL = { title: 0.55, office: 0.6, trade: 0.55, dawn: 0.6, door: 0.55 };
export function setBgm(name) {
  if (!ok() || (bgm && bgm.name === name) || (!bgm && !name)) return;
  if (bgm) stopBgm(bgm);
  bgm = null;
  if (name && BGM[name]) { bgm = mkBgm(name, BGM_VOL[name]); BGM[name](bgm); }
}
// 게임 루프에서 매 프레임 호출: 다가오는 음표를 0.3초 앞까지 예약
export function audioTick() {
  if (!bgm || !A || A.state !== 'running') return;
  for (const j of bgm.jobs) { if (j.next < now() - 1) j.next = now(); while (j.next < now() + 0.3) { j.fn(Math.max(0, j.next - now())); j.next += j.gap(); } }   // 화면이 오래 멈췄다 풀리면 밀린 음표는 건너뛴다(한꺼번에 내면 귀가 아플 만큼 크다)
}

// ── 효과음
const guard = (fn) => (...a) => (ensure() ? fn(...a) : undefined);
export const drum = guard((v = 1) => { for (let i = 0; i < 3; i++) wood(i * 0.3, [0.9, 0.7, 0.6][i] * v, 0.85, { wet: 0.5 }); });
export const tungChant = guard((v = 1) => { for (let i = 0; i < 3; i++) { wood(i * 0.62, 0.9 * v, 0.9, { wet: 0.45 }); voice(i * 0.62, TUNG, { pitch: 78, vol: 0.55 * v, growl: 2.5 }); } });
export const whisper = guard((v = 1) => { voice(0, SAHUR, { whisper: true, vol: 1.6 * v, wet: 0.6 }); voice(0.6, SAHUR, { whisper: true, vol: 0.9 * v, wet: 0.8 }); });
export const call = guard(() => {
  let t = 0; for (let i = 0; i < 3; i++) { wood(t, 0.9, 0.85, { wet: 0.5 }); voice(t, TUNG, { pitch: 70, vol: 0.5, growl: 3 }); t += 0.55; }
  voice(t + 0.15, SAHUR, { pitch: 64, vol: 0.6, growl: 4, shake: 0.08 }); voice(t + 0.15, SAHUR, { whisper: true, vol: 1.2, wet: 0.7 });
});
export const laugh = guard(() => { for (let i = 0; i < 4; i++) voice(i * 0.34, [['n', 0.06, 'h'], ['v', 0.2, 'u', 1 - i * 0.06]], { pitch: 75, vol: 0.45, growl: 3, breath: 0.25 }); });
export const growl = guard(() => { voice(0, [['v', 0.3, 'o'], ['v', 1.0, 'u', 0.85], ['v', 0.6, 'o', 0.7]], { pitch: 52, vol: 0.7, growl: 6, shake: 0.12, breath: 0.4 }); N(0, 1.8, 0.1, { f: 300, q: 2, a: 0.3 }); });
export const sniff = guard(() => { for (let i = 0; i < 3; i++) N(i * 0.16, 0.11, 0.25, { f: 2800 + i * 300, q: 1.5, a: 0.03 }); N(0.7, 0.6, 0.12, { f: 900, q: 0.8, a: 0.1 }); });
export const drag = guard(() => {
  const t = now(), s = A.createBufferSource(), f = A.createBiquadFilter(), g = A.createGain();
  s.buffer = brown(); s.loop = true; f.type = 'bandpass'; f.frequency.value = 450; f.Q.value = 1.5; g.gain.setValueAtTime(0.0001, t);
  let tt = t; while (tt < t + 2.6) { g.gain.linearRampToValueAtTime(rnd(0.15, 0.6), tt + 0.06); tt += rnd(0.06, 0.14); }
  g.gain.linearRampToValueAtTime(0.0001, tt + 0.2);
  s.connect(f).connect(g).connect(sfx(0.4)); s.start(t); s.stop(tt + 0.3);
  wood(0.9, 0.4, 0.7, { wet: 0.4 }); wood(2.0, 0.35, 0.75, { wet: 0.4 });
});
// 발톱: 발이 닿을 때 다섯 발톱이 딱딱 부딪히고, 발을 떼며 바닥을 긁는다(걸렸다 미끄러지기를 되풀이하는 거친 잡음 + 가끔 삑 소리).
// v 세기, wet 울림, at 긁기 시작(초), dur 긁는 길이(초)
export const claw = guard((v = 1, { wet = 0.2, at = 0.34, dur = 0.34 } = {}) => {
  let c = 0.03; for (let i = 0; i < 5; i++) { N(c, 0.022, 0.5 * v * rnd(0.5, 1), { f: rnd(2200, 3900), q: 3, wet }); O('triangle', rnd(900, 1500), c, 0.016, 0.1 * v, { wet }); c += rnd(0.009, 0.026); }
  const L = dur * rnd(0.7, 1.15), t = now() + at + rnd(-0.03, 0.03), s = A.createBufferSource(), env = A.createGain(), p = rnd(0.88, 1.12); s.buffer = white(); s.loop = true;
  for (const [f, q, g] of [[1450, 5, 1.1], [2700, 9, 1.5], [4300, 8, 0.7]]) { const b = A.createBiquadFilter(), a = A.createGain(); b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(f * p, t); b.frequency.linearRampToValueAtTime(f * p * 0.78, t + L); a.gain.value = g; s.connect(b).connect(a).connect(env); }
  env.gain.setValueAtTime(0.0001, t); for (let x = 0; x < L; x += rnd(0.009, 0.024)) env.gain.setTargetAtTime(v * rnd(0.12, 1) * Math.sin(Math.PI * Math.min(1, 0.12 + x / L * 0.88)), t + x, 0.0025);   // 걸림과 미끄러짐
  env.gain.setTargetAtTime(0, t + L, 0.012); env.connect(sfx(wet)); s.start(t, Math.random() * 1.5); s.stop(t + L + 0.15);
  if (Math.random() < 0.35) O('sawtooth', rnd(1150, 1500), at + 0.05, L * 0.7, 0.03 * v, { to: rnd(850, 1050), bp: 1900, q: 7, a: 0.04, wet });   // 가끔 삐익
});
export const step = guard((v = 1) => {   // 무거운 발걸음 한 번(세게, ×1.8): 뒤꿈치 쿵 + 굽 딱 → 앞꿈치 → 바닥 쓸림. 멀수록(v 작을수록) 먹먹하고 울림이 큼
  const k = (0.2 + 0.8 * v) * 1.8, w = 0.65 - 0.3 * v, lp = 350 + 1500 * v, p = rnd(0.9, 1.1), t2 = rnd(0.07, 0.11);
  O('sine', 95 * p, 0, 0.13, 0.8 * k, { to: 50, glide: 0.1, wet: w });
  N(0, 0.07, 0.5 * k, { brown: true, type: 'lowpass', f: lp * 0.6, wet: w });
  N(0.004, 0.03, 0.3 * k, { f: 600 * p, q: 1.5, wet: w });
  O('sine', 120 * p, t2, 0.06, 0.25 * k, { to: 70, wet: w });
  N(t2, 0.06, 0.22 * k, { brown: true, type: 'lowpass', f: lp * 0.5, wet: w });
  N(t2 + 0.02, rnd(0.08, 0.14), 0.07 * k, { f: Math.min(lp * 1.4, 2500), q: 0.8, a: 0.02, wet: w });
  if (Math.random() < 0.2 * v) O('sawtooth', rnd(200, 260), 0.05, 0.25, 0.012 * k, { to: rnd(150, 190), bp: 700, q: 14, wet: w });   // 가끔 바닥 삐걱
  claw(0.3 * v, { wet: w, at: 0.3, dur: 0.3 });   // 복도의 진짜 발소리와 가짜 기척이 모두 이 함수라서 발톱 소리로는 구분되지 않는다
});
// 은신 중 사무실 안 발소리: 녹음 파일(10걸음)에서 한 걸음씩 차례로 잘라 게임의 걸음 박자에 맞춰 낸다. 디코드 전이면 합성 발소리
const STEP_CUTS = [[0.04, 1], [1.56, 0.83], [2.98, 0.61], [4.56, 0.45], [6.18, 0.66], [7.8, 0.49], [9.22, 0.59], [10.64, 0.36], [12.26, 0.33], [13.62, 0.39]];   // (걸음 시작 초, 상대 세기) 파일 분석값
const STEP_LEN = 0.85;   // 한 걸음 길이(초). 끝 0.15초는 서서히 줄인다
let stepIdx = 0;
export const stepInside = guard((v = 1, fast = false) => {   // fast: 들켜서 곧장 달려올 때(0.45초 간격). 짧고 세게 긁는다
  if (!smp.steps) return step(v);
  const [st, pk] = STEP_CUTS[stepIdx++ % STEP_CUTS.length];
  const s = A.createBufferSource(), g = A.createGain(), t = now(), vol = SAMPLE_GAIN.steps * v * Math.min(2.5, 1 / pk) * rnd(0.85, 1);
  s.buffer = smp.steps;
  g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + STEP_LEN - 0.15); g.gain.linearRampToValueAtTime(0.0001, t + STEP_LEN);
  s.connect(g).connect(sfx(0.2)); s.start(t, Math.max(0, st - 0.03), STEP_LEN);
  claw(v * (fast ? 0.7 : 0.55), fast ? { at: 0.16, dur: 0.16 } : undefined);
});
let roomIn = null, doorPan = {}, turned = false;
const panAt = (side) => (side === 'L' ? -0.65 : side === 'R' ? 0.65 : 0) * (turned ? -1 : 1);
// 사물함 안에서는 방 쪽으로 돌아서 있어 왼쪽 문이 오른쪽에 있다: 문소리의 좌우도 바꿔야 괴물이 나타나는 쪽에서 들린다(진짜·가짜 공통). 울리고 있던 소리는 함께 옮겨 가고, 새로 나는 소리는 처음부터 새 자리에서 난다
export function turnBack(v) { if (v === turned) return; turned = v; for (const side in doorPan) doorPan[side].pan.setTargetAtTime(panAt(side), A.currentTime, 0.04); doorPan = {}; }
function doorBus(side) {   // 문 위치(좌/우)로 소리를 기울이고, 큰 잔향 대신 작은 방 울림을 섞는다(헤드폰에서 문 쪽에서 들리게)
  if (!roomIn) { const c = A.createConvolver(); c.buffer = ir(0.5, 4); roomIn = A.createGain(); roomIn.gain.value = 0.35; roomIn.connect(c).connect(fxOut); }
  const g = A.createGain();
  if (A.createStereoPanner) { let p = doorPan[side]; if (!p) { p = doorPan[side] = A.createStereoPanner(); p.pan.value = panAt(side); p.connect(fxOut); p.connect(roomIn); } g.connect(p); }
  else { g.connect(fxOut); g.connect(roomIn); }
  return g;
}
// 속 빈 나무 문의 고유 진동(주파수, 길이, 세기): 손마디가 치면 문판 전체가 짧게 '퉁' 울린다
const DOOR_MODES = [[86, 0.2, 0.85], [138, 0.15, 0.6], [201, 0.11, 0.48], [297, 0.08, 0.34], [452, 0.055, 0.22], [668, 0.035, 0.13], [1010, 0.022, 0.07]];
const KNOCK_HITS = [0.02, 0.325, 0.635];   // 노크 녹음에서 두드리는 때(초, 파일 분석값)
const knockSynth = guard((side) => {   // (대체용 합성 노크) 진짜 노크(세게, v ×1.8): 손마디 '똑' + 문판 '퉁' 울림 + 문틀 걸쇠 미세한 떨림, 문 쪽 방향에서
  const d = doorBus(side), gap = rnd(0.15, 0.2);
  const times = Math.random() < 0.3 ? [0, gap, gap * 2, gap * 3.4] : [0, gap * 0.95, gap * 2];
  times.forEach((t, i) => {
    const v = (i === times.length - 1 ? 1 : rnd(0.72, 0.88)) * rnd(0.9, 1) * 1.8, p = rnd(0.97, 1.03), hard = rnd(0.8, 1.2);
    DOOR_MODES.forEach(([f, dur, vol]) => O('sine', f * p, t, dur * rnd(0.9, 1.1), vol * v, { a: 0.0015, dest: d }));
    N(t, 0.012, 0.45 * v * hard, { type: 'highpass', f: 2200, dest: d });              // 손마디가 닿는 '똑'
    N(t, 0.035, 0.5 * v, { brown: true, type: 'lowpass', f: 900, dest: d });           // 둔탁한 충격
    N(t + 0.002, 0.05, 0.2 * v, { f: 1500 * p, q: 3, dest: d });                       // 문판 표면 울림
    if (Math.random() < 0.5) N(t + 0.008, 0.035, 0.06 * v, { f: 3200, q: 6, dest: d }); // 문틀 속 걸쇠가 미세하게 떨림
  });
  return times;
});
export const knock = guard((side) => {   // 노크: 녹음 mp3(문 쪽 방향으로 기울임). 아직 디코드 전이면 합성 노크. 두드리는 때(지금부터 몇 초 뒤)를 돌려준다: 문이 그때마다 떨린다(office.jolt)
  const k = playSample('knock', side); if (!k) return knockSynth(side);
  knocksOn.add(k); k.s.onended = () => knocksOn.delete(k); return KNOCK_HITS;
});
// 숨을 신호: 노크가 멈추고 문고리가 돌아간 뒤 문이 천천히 삐걱 열린다(녹음 4초, 한 번). 디코드 전이면 합성 덜컥
let handleNow = null, handleAt = -99;
export const handleOpen = guard((side, from) => {
  const h = playSample('handle', side, from);
  if (!h) { rattle(side); return; }
  handleNow = h; handleAt = now(); h.s.onended = () => { if (handleNow === h) handleNow = null; };
});
function stopHandle() {   // 문이 벌컥 열리거나 덮칠 때: 삐걱 소리를 짧게 줄여 끊는다
  if (!handleNow) return; const { s, g } = handleNow; handleNow = null; const t = now();
  g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.08); try { s.stop(t + 0.1); } catch (e) { /* 이미 멈춤 */ }
}
const SLAM_AT = 0.27, SCREAM_AT = 0.25;   // 녹음 앞의 조용한 부분(초)은 건너뛴다: 문이 열리는 순간 '쾅', 덮치는 순간 비명(파일 분석값)
export const doorEnter = guard((side) => {   // 괴물이 들어온다: 문고리·삐걱 열림(handleOpen)에 이어 문을 쾅 닫는다(녹음). 디코드 전이면 합성 삐걱
  stopHandle();
  if (!playSample('slam', side, SLAM_AT)) creak();
});
const LEAVE_THUD = 1.51;   // 나가는 문 녹음에서 '쿵'(1.54초) 바로 앞의 조용한 곳(초). 그 앞은 살며시 여는 소리라 거의 들리지 않는다(파일 분석값)
export const doorLeave = guard((side, v) => {   // 괴물이 사무실을 뒤지고 나가며 문을 닫는다(녹음). 문이 닫히는 순간(monLeave, office.setMonster)에 '쿵'이 나게 그 자리부터 튼다. 디코드 전이면 합성 '쿵'
  if (playSample('leave', side, LEAVE_THUD, v)) return;
  const d = doorBus(side);
  O('sine', 75, 0, 0.5, 0.7, { to: 40, dest: d }); N(0, 0.12, 0.6, { brown: true, type: 'lowpass', f: 700, dest: d }); N(0.12, 0.02, 0.3, { f: 1800, q: 1, dest: d });
});
export const rattle = guard((side) => {   // 잠긴 문 손잡이(세게 비틂, v ×1.8): 쇠 울림 없이 둔탁한 '철컥'(걸쇠가 잠금에 걸림) + '덜컥'(문짝이 문틀에 부딪힘). 부딪히는 때(초)를 돌려준다(office.jolt)
  const d = doorBus(side), n = Math.random() < 0.6 ? 2 : 1, hits = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    const v = rnd(0.75, 1) * 1.8, turn = rnd(0.05, 0.09), p = rnd(0.9, 1.1);
    N(t, turn, 0.06 * v, { brown: true, type: 'lowpass', f: 1200, a: 0.02, dest: d });          // 손잡이를 돌리는 둔한 마찰
    const c = t + turn; hits.push(c);
    N(c, 0.015, 0.6 * v, { f: 1800 * p, q: 0.9, dest: d });                                    // 철-
    N(c + rnd(0.012, 0.02), 0.02, 0.45 * v, { f: 1300 * p, q: 0.9, dest: d });                 // -컥
    N(c, 0.07, 0.45 * v, { brown: true, type: 'lowpass', f: 380, dest: d });                   // 덜-
    O('sine', 95 * p, c, 0.08, 0.45 * v, { to: 60, dest: d });
    N(c + 0.01, 0.05, 0.25 * v, { f: 550 * p, q: 1.2, dest: d });                              // -컥 (문짝 나무 울림)
    const r = c + rnd(0.08, 0.12);
    N(r, 0.012, 0.25 * v, { f: 2200, q: 0.9, dest: d });                                       // 손잡이가 되돌아가며 탁
    N(r, 0.03, 0.15 * v, { brown: true, type: 'lowpass', f: 600, dest: d });
    t = r + rnd(0.04, 0.08);
  }
  return hits;
});
export const creak = guard(() => {
  if (now() - handleAt < 5) return;   // 방금 문고리·문 열림 녹음이 났으면 합성 삐걱은 생략
  const t = now(), o = A.createOscillator(), bp = A.createBiquadFilter(), g = A.createGain(), am = A.createOscillator(), ag = A.createGain();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(110, t); o.frequency.linearRampToValueAtTime(190, t + 2.2);
  bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 9; am.frequency.value = 23; ag.gain.value = 0.3; am.connect(ag).connect(g.gain);
  g.gain.setValueAtTime(0.4, t); g.gain.linearRampToValueAtTime(0, t + 2.3);
  o.connect(bp).connect(g).connect(sfx(0.5)); [o, am].forEach((n) => { n.start(t); n.stop(t + 2.4); });
});
export const doorBurst = guard(() => {
  stopHandle();
  O('sine', 70, 0, 1.4, 0.65, { to: 28 }); N(0, 0.5, 0.5, { f: 2500, to: 400, q: 0.5 });
  metal(0, 110, 0.5, 2.2, { wet: 0.5 }); metal(0.02, 157, 0.3, 1.6, { wet: 0.5 });
  for (let i = 0; i < 6; i++) metal(0.25 + i * rnd(0.05, 0.12), rnd(600, 1500), 0.05, 0.25);
});
export const lockerBurst = guard(() => {   // 너무 일찍 숨어 들켰을 때 괴물이 사물함 철문을 벌컥 연다(녹음, 정면). 디코드 전이면 합성
  stopHandle();
  if (!smp.locker) return lockerBurstSynth();
  const s = A.createBufferSource(), g = A.createGain(); s.buffer = smp.locker; g.gain.value = SAMPLE_GAIN.locker;
  s.connect(g).connect(sfx(0.35)); s.start(now());
});
const lockerBurstSynth = guard(() => {   // 합성 사물함 벌컥(녹음 대체, 방망이 대체음)
  N(0, 0.06, 0.9, { type: 'highpass', f: 1500 });
  metal(0, 260, 0.55, 1.8, { wet: 0.35 }); metal(0.01, 389, 0.35, 1.4, { wet: 0.35 }); metal(0.02, 611, 0.2, 1.0);
  O('sine', 90, 0, 0.8, 0.7, { to: 35 }); O('sawtooth', 600, 0.15, 0.9, 0.12, { to: 1400, lp: 4000 });
});
export const hideSound = guard(() => {   // 사물함에 들어감(화면이 바뀌는 순간 철문이 '철컥' 닫힌다) + 떨리는 숨
  metal(0.02, 420, 0.22, 0.4); N(0.02, 0.08, 0.3, { brown: true, type: 'lowpass', f: 400 });
  for (let i = 0; i < 2; i++) { const t0 = 0.6 + i * 2.1; N(t0, 0.95, 0.25, { f: 1150, q: 0.8, a: 0.7, wet: 0.1 }); N(t0 + 1.0, 1.0, 0.18, { f: 700, q: 0.9, a: 0.08, wet: 0.1 }); }
});
export const breath = guard(() => { N(0, 0.95, 0.2, { f: 1150, q: 0.8, a: 0.7, wet: 0.1 }); N(1.0, 1.0, 0.15, { f: 700, q: 0.9, a: 0.08, wet: 0.1 }); }); // 은신 중 숨: 들이쉬고 내쉬기 한 번
export const lean = guard((side) => { const dest = side && doorBus(side); O('sawtooth', 78, 0, 0.75, 0.05, { to: 52, dest }); O('triangle', 132, 0.05, 0.6, 0.14, { to: 84, dest }); for (const [t, v] of [[0.02, 0.3], [0.19, 0.2], [0.31, 0.34], [0.52, 0.24]]) N(t, 0.035, v, { f: rnd(900, 1700), q: 2.5, wet: 0.12, dest }); }); // 들여다보기 예고: 사물함 앞에서 나무 몸통이 우두둑 굽는다 (side: 타이틀에서 그쪽 문 너머로)
// ── 한밤중의 전화: 두 개의 종을 번갈아 치는 벨, 전화선 너머의 숨과 목소리. 문 앞에 누가 오면 phoneStop으로 그 자리에서 끊는다(노크와 문고리 소리를 덮지 않게)
let ringOut = null, lineOut = null;
export const RING_SEC = 1.15;
export const ring = guard((v = 1) => {
  const t = now(), g = ringOut = A.createGain(), env = A.createGain(), lfo = A.createOscillator(); g.connect(sfx(0.3)); env.connect(g);
  env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(0.4 * v, t + 0.012); env.gain.setValueAtTime(0.4 * v, t + RING_SEC); env.gain.exponentialRampToValueAtTime(0.0001, t + RING_SEC + 0.9);
  lfo.type = 'square'; lfo.frequency.value = 11; const all = [lfo];
  for (const [f, turn] of [[1180, 1], [1492, -1]]) { // 추가 한쪽을 치면 다른 쪽은 잦아든다
    const am = A.createGain(), dep = A.createGain(); am.gain.value = 0.55; dep.gain.value = 0.42 * turn; lfo.connect(dep).connect(am.gain); am.connect(env);
    for (const [r, a] of [[1, 0.5], [2.41, 0.22], [3.93, 0.12]]) { const o = A.createOscillator(), og = A.createGain(); o.frequency.value = f * r; og.gain.value = a; o.connect(og).connect(am); all.push(o); }
  }
  all.forEach((n) => { n.start(t); n.stop(t + RING_SEC + 1); });
  O('triangle', 150, 0, RING_SEC, 0.1 * v, { dest: g });   // 몸통과 책상이 함께 떤다
});
function line() {   // 전화선: 가운데 음만 남은 거친 소리
  if (lineOut) return lineOut.in; const g = A.createGain(), hp = A.createBiquadFilter(), lp = A.createBiquadFilter(), ws = A.createWaveShaper(), end = A.createGain();
  hp.type = 'highpass'; hp.frequency.value = 380; lp.frequency.value = 2700; ws.curve = curve(2.5); end.gain.value = 0.55; g.connect(hp).connect(lp).connect(ws).connect(end).connect(sfx(0.08)); lineOut = { in: g, end }; return g;
}
export const phoneStop = guard(() => { const t = now(); for (const g of [ringOut, lineOut && lineOut.end]) if (g) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.012); } ringOut = lineOut = null; });
export const handset = guard((up) => { metal(0, up ? 720 : 540, 0.12, 0.09); N(0, 0.05, up ? 0.2 : 0.4, { f: up ? 1500 : 900, q: 1.2 }); if (!up) { O('sine', 150, 0, 0.12, 0.3, { to: 90 }); metal(0.03, 1180, 0.03, 0.5); } });
export const phoneVoice = guard((sec, soft = false) => {   // 낮게 웅얼거리는 말(뜻은 화면의 글로). sec: 글이 다 쳐질 때까지 · soft: 47번. 높고 떨리는, 기운 없는 목소리
  const seq = []; let left = sec; while (left > 0) { const d = rnd(0.09, 0.2), n = rnd(0.03, 0.06); seq.push(['n', n, pick(['t', 's', 'h'])], ['v', d, pick(['a', 'u', 'eu', 'o', 'ng']), rnd(0.8, 1.12)]); left -= d + n; if (Math.random() < 0.16) { seq.push(['x', 0.16, 'ng']); left -= 0.16; } }
  N(0, sec + 0.4, 0.05, { f: 1500, q: 0.4, a: 0.05, dest: line() }); voice(0, seq, soft ? { pitch: 146, vol: 0.5, shake: 0.09, breath: 0.75, dest: line() } : { pitch: 64, vol: 0.55, growl: 3, shake: 0.08, breath: 0.35, dest: line() });
});
export const phoneBreath = guard((v = 1) => { N(0, 0.95, 0.5 * v, { f: 900, q: 0.7, a: 0.6, dest: line() }); N(1.05, 1.1, 0.7 * v, { f: 620, q: 0.8, a: 0.12, dest: line() }); });
export const lightsOut = guard(() => { N(0, 0.03, 0.45, { f: 1800, q: 1 }); metal(0.01, 410, 0.2, 0.2); O('sawtooth', 118, 0.04, 0.9, 0.09, { to: 38, lp: 700 }); });   // 차단기가 떨어지고 형광등의 웅 소리가 죽는다
export const lightsOn = guard(() => { for (const t of [0, 0.16, 0.42]) { metal(t, 2300, 0.05, 0.12); N(t, 0.02, 0.12, { type: 'highpass', f: 3500 }); } O('square', 120, 0.42, 0.5, 0.02, { lp: 600 }); });   // 형광등이 깜빡이며 켜진다
// 전화로 한 약속들
export const dread = guard(() => { for (const f of [49, 51.9]) O('sawtooth', f, 0, 2.8, 0.15, { to: f * 0.84, lp: 620, a: 0.9, wet: 0.5 }); N(0, 1.0, 0.3, { f: 320, to: 1500, q: 1.2, a: 0.9, wet: 0.5 }); O('sine', 66, 0.95, 1.7, 0.6, { to: 30, wet: 0.4 }); metal(0.95, 184, 0.15, 2.2, { wet: 0.6 }); });   // 그것을 불러들였다(내기, 깨진 침묵): 바닥에서 부풀어 오르다 무겁게 떨어진다
export const clockStop = guard(() => { for (const [t, v] of [[0, 1], [0.5, 0.9], [1.0, 0.75], [1.66, 0.5]]) { N(t, 0.014, 0.5 * v, { type: 'highpass', f: 2600, wet: 0.15 }); metal(t, 2100, 0.07 * v, 0.07, { wet: 0.15 }); } metal(1.7, 700, 0.05, 0.9, { wet: 0.4 }); });   // 초침이 느려지다 멎는다
export const shush = guard(() => { N(0, 1.4, 0.34, { f: 4300, to: 3000, q: 0.8, a: 0.2, wet: 0.3 }); O('sine', 98, 0.2, 2.6, 0.2, { a: 0.8, wet: 0.5 }); });   // 쉿
export const bend = guard(() => {   // 사물함 철문이 휜다
  O('sawtooth', 132, 0, 1.3, 0.3, { to: 74, bp: 620, q: 7, a: 0.1, wet: 0.35 }); O('sawtooth', 92, 0.3, 1.0, 0.24, { to: 150, bp: 980, q: 9, a: 0.18, wet: 0.35 });
  for (const [t, f, v] of [[0.12, 610, 0.1], [0.55, 420, 0.14], [0.95, 505, 0.1]]) metal(t, f, v, 0.5, { wet: 0.35 }); O('sine', 92, 1.18, 0.3, 0.45, { to: 55 }); metal(1.18, 260, 0.2, 0.7, { wet: 0.35 });
});
export const nextDoor = guard(() => {   // 옆 사무실: 벽 너머로 문이 벌컥 열리고, 비명이 나다가 세 번 둔탁한 소리와 함께 끊긴다. 벽에 막혀 낮은 소리만 넘어온다
  const wall = A.createBiquadFilter(), far = A.createGain(), hits = [2.1, 2.62, 3.14]; wall.frequency.value = 620; wall.Q.value = 0.5; far.gain.value = 0.36; wall.connect(far).connect(sfx(0.5));
  const thud = (at, v) => { O('sine', 78, at, 0.4, 0.7 * v, { to: 38, dest: wall }); N(at, 0.12, 0.8 * v, { brown: true, type: 'lowpass', f: 300, dest: wall }); }; thud(0, 0.8); hits.forEach((at) => thud(at, 1));
  if (!smp.scream) { voice(0.45, [['v', 1.0, 'a', 1], ['v', 0.65, 'a', 1.5]], { pitch: 230, vol: 0.9, growl: 5, shake: 0.14, dest: wall }); return; }
  const t = now() + 0.45, end = now() + hits[0], s = A.createBufferSource(), g = A.createGain(); s.buffer = smp.scream; g.gain.setValueAtTime(2.6, t); g.gain.setValueAtTime(2.6, end); g.gain.linearRampToValueAtTime(0, end + 0.09); s.connect(g).connect(wall); s.start(t, SCREAM_AT); s.stop(end + 0.2);
});
const slide = (t, dest) => { N(t, 0.4, 1.1, { f: 3000, to: 2000, q: 1.1, a: 0.14, dest }); N(t + 0.46, 0.12, 0.7, { f: 2400, q: 1, a: 0.03, dest }); };   // 문 밑으로 종이가 스윽 들어온다
export const spared = guard((side) => { stopHandle(); slide(0.7, doorBus(side)); });   // 문고리가 멎고, 문 밑으로 지폐가
export const repaid = guard((side) => {   // 06:00, 47번이 갚으러 왔다: 손마디로 아주 작게 세 번, 그리고 봉투. 게임 속 노크보다 느리고 여리다
  stopKnocks(); stopHandle(); const d = doorBus(side);
  for (const t of [0.45, 0.93, 1.41]) { DOOR_MODES.forEach(([f, dur, vol]) => O('sine', f * 1.12, t, dur * 0.8, vol * 0.55, { a: 0.002, dest: d })); N(t, 0.012, 0.16, { type: 'highpass', f: 2200, dest: d }); N(t, 0.03, 0.2, { brown: true, type: 'lowpass', f: 900, dest: d }); }
  slide(2.35, d);
});

export const doorLock = guard(() => { metal(0, 1300, 0.22, 0.1); metal(0.05, 820, 0.28, 0.16); N(0.04, 0.05, 0.25, { type: 'highpass', f: 2200 }); }); // 문 잠금: 걸쇠가 '찰칵' 걸린다
export const lockerOut = guard(() => { metal(0, 460, 0.35, 0.3); O('sawtooth', 220, 0.08, 0.4, 0.05, { to: 320, bp: 900, q: 8 }); });
export const heart = guard(() => { O('sine', 62, 0, 0.16, 0.7, { to: 40 }); O('sine', 55, 0.18, 0.2, 0.45, { to: 38 }); });
export const warnSound = guard(() => { for (let i = 0; i < 3; i++) { O('square', 880, i * 0.32, 0.14, 0.25, { lp: 2200 }); O('square', 622, i * 0.32 + 0.15, 0.14, 0.25, { lp: 2200 }); } });
export const liquidated = guard(() => {
  const t = now(), o = A.createOscillator(), g = A.createGain(); o.type = 'sawtooth';
  for (let i = 0; i < 14; i++) o.frequency.setValueAtTime(800 * Math.pow(0.8, i) * rnd(0.85, 1.15), t + i * 0.05);
  g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
  o.connect(g).connect(sfx(0.3)); o.start(t); o.stop(t + 0.85);
  O('sine', 70, LIQ_BOOM, 1.2, 0.6, { to: 32 }); metal(LIQ_BOOM, 140, 0.15, 1.5);
});
export const news = guard(() => { for (let i = 0; i < 9; i++) N(i * rnd(0.06, 0.09), 0.012, 0.16, { type: 'highpass', f: 3000 }); metal(0.6, 1800, 0.06, 0.6, { wet: 0.4 }); });
export const chime = guard(() => { metal(0, 196, 0.35, 3.8, { wet: 0.5 }); metal(0.004, 197.6, 0.2, 3.5, { wet: 0.5 }); });
export const LISTING_LEAD = 2.2, LIQ_BOOM = 0.65;   // 상장 소리의 종, 청산 소리의 '쿵'이 나는 때(초): 화면을 여기에 맞춘다(main.js)
export const listing = guard(() => {   // 바람이 부풀어 오르다 → 종 → 퉁퉁퉁
  N(0, LISTING_LEAD, 0.25, { f: 300, to: 3000, q: 2, a: 2.0, wet: 0.6 }); metal(LISTING_LEAD, 98, 0.4, 4.5, { wet: 0.6 });
  for (let i = 0; i < 3; i++) wood(LISTING_LEAD + 0.4 + i * 0.3, 0.5, 0.9, { wet: 0.5 });
});
export const staticBurst = guard(() => { N(0, 0.02, 0.3, { type: 'highpass', f: 3000 }); N(0.02, 0.18, 0.12, { f: 6000, q: 0.5 }); O('sine', 1200, 0.2, 0.06, 0.05); });
export const signalLost = guard(() => { N(0, 1.3, 0.16, { f: 3000, to: 600, q: 0.6 }); O('sine', 1000, 0, 0.9, 0.05, { to: 380 }); });
export const scream = guard((last = 2.45) => {   // last: 방망이가 마지막으로 내려치는 때(초, motion.js HITS). BAD 저음은 그 순간에 울린다
  stopHandle();   // 점프 스케어 + BAD 저음. 비명은 녹음 mp3(정면, 4초부터 서서히 줄임), 디코드 전이면 합성 비명
  const sc = playSample('scream', null, SCREAM_AT);
  if (sc) {
    const t = now(); sc.g.gain.setValueAtTime(SAMPLE_GAIN.scream, t + 3.8); sc.g.gain.linearRampToValueAtTime(0, t + 4.8); sc.s.stop(t + 4.9);
    O('sine', 120, 0, 1.5, 0.65, { to: 30 }); wood(0, 1, 0.7);   // 첫 충격(쿵)
  } else {
  O('sine', 120, 0, 1.5, 0.65, { to: 30 }); N(0, 1.6, 0.45, { f: 4000, q: 0.4 });
  voice(0, [['v', 1.3, 'a', 1], ['v', 0.3, 'a', 1.7]], { pitch: 240, vol: 0.55, growl: 8, shake: 0.15 });
  O('sawtooth', 900, 0, 1.4, 0.18, { to: 160 }); O('square', 1400, 0, 1.2, 0.1, { to: 220 }); wood(0, 1, 0.7); metal(0.02, 260, 0.4, 1.5);
  }
  O('sine', 110, last, 3, 0.55, { to: 25 }); metal(last, 73, 0.5, 4, { wet: 0.6 });
  O('sawtooth', 55, last + 0.3, 3, 0.08, { lp: 400, a: 0.8 }); O('sawtooth', 58.3, last + 0.3, 3, 0.08, { lp: 400, a: 0.8 });
});
export const batHit = guard((last = false) => {   // 점프 스케어에서 방망이가 내려칠 때(녹음, 정면). 마지막 일격은 더 크고 낮게. 디코드 전이면 합성 '쾅'
  if (!smp.bat) return lockerBurstSynth();
  const s = A.createBufferSource(), g = A.createGain();
  s.buffer = smp.bat; s.playbackRate.value = last ? 0.9 : rnd(0.95, 1.05); g.gain.value = SAMPLE_GAIN.bat * (last ? 1.3 : 1);
  s.connect(g).connect(sfx(0.25)); s.start(now());
});
// 06:00: 문 앞의 노크와 삐걱임이 엔딩 화면 위로 이어지지 않게 끊고 시작한다
export const winSound = guard(() => {
  stopKnocks(); stopHandle();
  creak(); [261.6, 329.6, 392, 493.9, 587.3].forEach((f, i) => O('sawtooth', f, 1.2 + i * 0.12, 5, 0.035, { a: 1.8, lp: 1400, wet: 0.6 }));
  N(1.0, 5, 0.06, { f: 500, q: 0.4, a: 2, wet: 0.5 });
});
export const loseSound = guard(() => {
  stopKnocks(); stopHandle();
  for (let i = 0; i < 4; i++) metal(i * 1.1, 196, 0.25, 2.5, { wet: 0.5 });
  [220, 261.6, 311.1].forEach((f) => O('triangle', f, 4.4, 3.5, 0.06, { a: 0.6, lp: 1000, wet: 0.6 }));
});
// UI 피드백음
export const powerOn = guard(() => {   // 브라운관 전원 켜기: 스위치 딸깍 → 소자(degauss) 웅 → 정전기 지직 → 고음 휘슬
  N(0, 0.03, 0.5, { type: 'highpass', f: 2500, wet: 0.1 }); O('square', 140, 0, 0.05, 0.25, { to: 70, lp: 900, wet: 0.1 });
  O('sawtooth', 50, 0.06, 0.9, 0.22, { a: 0.03, lp: 420, wet: 0.15 }); O('sine', 100, 0.06, 0.75, 0.2, { a: 0.02, to: 92, wet: 0.15 });
  N(0.06, 0.6, 0.1, { brown: true, type: 'lowpass', f: 300, a: 0.04, wet: 0.15 });
  for (let i = 0; i < 7; i++) N(0.25 + i * rnd(0.04, 0.09), 0.015, 0.22, { type: 'highpass', f: 4000, wet: 0.1 });
  N(0.3, 0.35, 0.08, { f: 5000, q: 0.5, a: 0.02, wet: 0.1 });
  O('sine', 14500, 0.32, 1.1, 0.012, { a: 0.15, to: 15600, glide: 0.4, wet: 0 });
});
export const powerOff = guard(() => {   // 브라운관 전원 끄기: 스위치 딸깍 → 화면이 줄며 '퓽' 낮아지는 방전음 → 잔류 휘슬 소멸
  N(0, 0.03, 0.5, { type: 'highpass', f: 2500, wet: 0.1 }); O('square', 120, 0, 0.05, 0.25, { to: 60, lp: 900, wet: 0.1 });
  O('sawtooth', 50, 0, 0.35, 0.18, { lp: 380, wet: 0.15 });
  O('sine', 900, 0.03, 0.5, 0.12, { to: 45, glide: 0.45, wet: 0.2 }); O('triangle', 320, 0.03, 0.45, 0.08, { to: 30, glide: 0.4, lp: 1200, wet: 0.2 });
  for (let i = 0; i < 4; i++) N(0.05 + i * rnd(0.05, 0.1), 0.015, 0.16, { type: 'highpass', f: 4000, wet: 0.1 });
  O('sine', 15600, 0, 0.9, 0.012, { to: 13000, glide: 0.9, wet: 0 });
});
export const typeKey = guard(() => { N(0, 0.01, rnd(0.12, 0.2), { type: 'highpass', f: rnd(2600, 3600), wet: 0.05 }); N(0, 0.02, 0.06, { brown: true, type: 'lowpass', f: 700, wet: 0.05 }); });   // 계약서 타자 소리
export const PAPER_FALL = 0.26;   // 신문이 바닥에 닿는 때(초). style.css의 paperdrop과 같다
export const newspaper = guard(() => {   // 조간이 책상에 툭 떨어진다: 펄럭 → 툭 → 종이가 자리를 잡으며 바스락
  N(0, PAPER_FALL + 0.02, 0.24, { f: 1300, to: 3400, q: 0.7, a: 0.18, wet: 0.08 });
  O('sine', 124, PAPER_FALL, 0.17, 0.55, { to: 60, wet: 0.12 }); N(PAPER_FALL, 0.1, 1.3, { brown: true, type: 'lowpass', f: 520, wet: 0.12 }); N(PAPER_FALL, 0.045, 0.42, { f: 2500, q: 0.6, wet: 0.1 });
  for (const [t, v] of [[0.1, 0.14], [0.17, 0.09], [0.3, 0.05]]) N(PAPER_FALL + t, 0.07, v, { type: 'highpass', f: 3200, a: 0.02, wet: 0.06 });
});
// 서명: 종이 위를 긋는 펜 세 획(쓱 쓱 쓱). 획마다 대역 잡음이 높은 데서 낮은 데로 미끄러진다
export const penSign = guard(() => {
  [[0, 0.42], [0.5, 0.42], [1.0, 0.26]].forEach(([t, d]) => {
    N(t, d, 0.16, { type: 'bandpass', f: rnd(3600, 4600), to: rnd(1800, 2600), q: 1.4, a: 0.05, wet: 0.04 });
    N(t + 0.02, d * 0.9, 0.05, { type: 'highpass', f: 6500, a: 0.04, wet: 0.02 });
  });
});
export const startSound = guard(() => { O('triangle', 330, 0, 0.18, 0.25); O('triangle', 495, 0.14, 0.25, 0.25); });
// 비디오테이프: 재생(테이프가 걸리고 모터가 돈다) · 되감기(sec초 동안 빨라지다 덜컥 멈춘다)
export const tapeIn = guard(() => { N(0, 0.06, 0.9, { f: 420, q: 1.1 }); O('square', 92, 0.01, 0.09, 0.42, { to: 58, lp: 420 }); N(0.17, 0.03, 0.45, { f: 1500, q: 1.4 }); O('sawtooth', 58, 0.2, 1.2, 0.1, { to: 104, glide: 0.5, lp: 520, a: 0.2 }); });
export const rewind = guard((sec) => { O('sawtooth', 210, 0, sec, 0.1, { to: 820, lp: 1700, a: 0.1 }); N(0, sec, 0.26, { f: 2200, to: 5200, q: 0.8, a: 0.08 }); N(sec, 0.06, 0.9, { f: 420, q: 1.1 }); });
export const blip = guard((kind) => {
  if (kind === 'buy') { O('sine', 659, 0, 0.12, 0.22, { lp: 3000 }); O('sine', 988, 0.07, 0.18, 0.18, { lp: 3000 }); N(0, 0.015, 0.1, { type: 'highpass', f: 5000 }); }
  else if (kind === 'sell') { O('sine', 988, 0, 0.12, 0.2, { lp: 3000 }); O('sine', 587, 0.07, 0.22, 0.2, { lp: 3000 }); N(0, 0.015, 0.1, { type: 'highpass', f: 5000 }); }
  else if (kind === 'order') { N(0, 0.02, 0.5, { type: 'highpass', f: 4000 }); O('sine', 1500, 0.01, 0.08, 0.15); }
  else if (kind === 'fill') [880, 1108.7, 1318.5].forEach((f, i) => O('sine', f, i * 0.07, 0.3, 0.13, { wet: 0.4 }));
  else O('sawtooth', 160, 0, 0.15, 0.18, { to: 110 });
});
