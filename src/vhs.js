// 비디오테이프(VHS) 연출: VCR 도트 글자, 트래킹 띠, 되감기, 일시정지. 오버레이는 모두 클릭 통과이고 게임 규칙과 이어지지 않는다.
// 띠가 지나가는 때는 시간으로만 정한다. 괴물·노크·시세에 맞춰 부르지 않는다(진짜·가짜를 가르는 단서가 된다). 거래 화면에는 움직이는 것을 내지 않는다.
import { FX } from './config.js';
const T = FX.TAPE, still = matchMedia('(prefers-reduced-motion:reduce)'), $ = (id) => document.getElementById(id);

// 5×7 도트 글자. 한 줄이 5비트(왼쪽이 큰 자리)
const DOT = {
  A: [14, 17, 17, 31, 17, 17, 17], C: [14, 17, 16, 16, 16, 17, 14], E: [31, 16, 16, 30, 16, 16, 31], H: [17, 17, 17, 31, 17, 17, 17], L: [16, 16, 16, 16, 16, 16, 31], O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10], Y: [17, 17, 10, 4, 4, 4, 4],
  0: [14, 17, 17, 17, 17, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 6, 8, 16, 31], 3: [30, 1, 1, 14, 1, 1, 30], 4: [2, 6, 10, 18, 31, 2, 2], 5: [31, 16, 30, 1, 1, 17, 14], 6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8], 8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 2, 12],
  ':': [0, 4, 4, 0, 4, 4, 0], '/': [1, 1, 2, 4, 8, 16, 16], '▶': [16, 24, 28, 30, 28, 24, 16], '◀': [1, 3, 7, 15, 7, 3, 1], '‖': [27, 27, 27, 27, 27, 27, 27], '■': [0, 31, 31, 31, 31, 31, 0], ' ': [],
};
// 글자를 도트 그림(svg)으로. 테이프처럼 붉은색과 푸른색이 좌우로 조금 어긋난다
export function dots(el, text) {
  let d = ''; [...text].forEach((ch, i) => DOT[ch].forEach((row, y) => { for (let x = 0; x < 5; x++) if (row >> (4 - x) & 1) { let n = 1; while (x + n < 5 && row >> (4 - x - n) & 1) n++; d += `M${i * 6 + x} ${y}h${n}v1h${-n}z`; x += n; } }));
  el.innerHTML = `<svg viewBox="-1 -1 ${text.length * 6 + 1} 9" aria-hidden="true"><path d="${d}" fill="#000" opacity=".55" transform="translate(.6 .6)"/><path d="${d}" fill="#ff2a4a" opacity=".55" transform="translate(.4 0)"/><path d="${d}" fill="#20c8ff" opacity=".5" transform="translate(-.4 0)"/><path d="${d}" fill="currentColor"/></svg>`;
}

// 셰이더(office.js)가 읽는 값. y: 띠의 높이(0 아래 ~ 1 위), a: 띠의 세기, bad: 화면 전체가 밀리는 세기, mv: 움직임(0이면 색 번짐만)
export const tape = { y: 0, a: 0, bad: 0, mv: 1 };
let band, rew, at = null, wait = T.FIRST, drawn = 0, offAt = 0, rewAt = 0, rewFrom = 0, rewText = null, after = null, paused = false;
const rnd = ([a, b]) => a + Math.random() * (b - a);

export function initTape(crt) {
  rew = document.createElement('canvas'); rew.className = 'tape-rew'; rew.width = 256; rew.height = 120;
  band = document.createElement('canvas'); band.className = 'tape-band'; band.width = 256; band.height = 14;
  crt.append(band); $('osd').before(rew);   // 되감는 잡음은 'REW' 글자 뒤에
}
// 가로로 꼬리를 끄는 흰 점들. dense(y): 그 줄에 점이 생길 확률
function streaks(cv, dense, max = 255) {
  const g = cv.getContext('2d'), w = cv.width, h = cv.height, im = g.createImageData(w, h), px = new Uint32Array(im.data.buffer);
  for (let y = 0; y < h; y++) { const p = dense(y / h) * (0.2 + Math.random() * 1.6); let v = 0; for (let x = 0; x < w; x++) { if (Math.random() < p) v = max * (0.43 + Math.random() * 0.57); v *= 0.86; px[y * w + x] = ((v << 24) | 0xfffff4) >>> 0; } }
  g.putImageData(im, 0, 0);
}
function bandAt(y, a) { band.style.display = a > 0 ? 'block' : 'none'; band.style.opacity = a; band.style.bottom = (y - T.BAND / 2) * 100 + '%'; }
function endBand() { if (at !== null) { at = null; wait = rnd(T.GAP); } tape.a = 0; bandAt(0, 0); }

// VCR 표시. over: 일시정지·결과 창 위에 뜬다 · sec: 떠 있는 시간(0이면 다음 표시까지)
function show(text, sub = '', over = false, sec = 0) {
  const o = $('osd'); o.innerHTML = '<div></div><div class="sub"></div>'; dots(o.firstChild, text); if (sub) dots(o.lastChild, sub);
  o.classList.toggle('over', over); o.style.display = 'block'; offAt = sec ? performance.now() + sec * 1000 : 0;
}
export function osdOff() { $('osd').style.display = 'none'; offAt = 0; stopRew(); paused = false; bandAt(0, 0); }   // 메인 메뉴로: 멈춘 화면의 띠도 걷는다
function stopRew() { rewAt = 0; rew.style.display = 'none'; after = null; }

const play = (stage, count) => { show('PLAY ▶', `TAPE ${stage}/${count}`, false, T.OSD); if (at === null) wait = 0; };   // 테이프가 돌기 시작하면 띠가 한 번 지나가며 화면이 자리를 잡는다
export function tapePlay(stage, count) { stopRew(); play(stage, count); }
export function tapePause(on) { paused = on; if (on) { stopRew(); show('PAUSE ‖', '', true); } else { bandAt(0, 0); show('PLAY ▶', '', false, 1.2); } }
export function tapeStop() { stopRew(); show('STOP ■', '', true); }
// 다시 도전: 지난밤이 끝난 시각(from)에서 00:00까지 되감고 나서 재생. clock이 없으면(전화에 시계를 팔았다) 시각은 감춘다
export function tapeRewind(from, clock, stage, count) {
  rewAt = performance.now(); rewFrom = from; rewText = clock; after = () => play(stage, count); show('REW ◀◀', clock ? clock(from) : ''); rew.style.display = 'block';
}
export const tapeHit = (v) => { if (!still.matches) tape.bad = Math.max(tape.bad, v); };

// 매 프레임. 띠는 타이틀과 사무실에서만 지나간다
export function tapeTick(dt, now, mode) {
  tape.mv = still.matches ? 0 : 1; tape.bad = Math.max(0, tape.bad - dt * 2);
  if (offAt && now > offAt) { $('osd').style.display = 'none'; offAt = 0; }
  const redraw = now - drawn > 70; if (redraw) drawn = now;
  if (rewAt) {
    const k = (now - rewAt) / 1000 / T.REW;
    if (k >= 1) { const f = after; stopRew(); f(); }
    else { /* 번쩍이지 않게 어둡게, 한 자리를 1초에 세 번 넘게 지나지 않게 띠를 흘려보낸다 */ if (redraw) { streaks(rew, (y) => ((y * 2.2 + k * 2.4) % 1 < 0.28 ? 0.1 : 0.004), 120); if (rewText) dots($('osd').lastChild, rewText(rewFrom * (1 - k))); } tapeHit(0.35); return; }
  }
  if (paused) { if (mode === 'title' || mode === 'end') paused = false; else { if (tape.mv && !document.body.classList.contains('m')) { bandAt(0.1, 0.5); if (redraw) streaks(band, (y) => 0.1 * Math.sin(y * Math.PI)); } return; } }
  if (!tape.mv || (mode !== 'title' && mode !== 'office')) return endBand();
  if (at === null) { if ((wait -= dt) > 0) return; at = 0; }
  const k = (at += dt) / T.SEC; if (k >= 1) return endBand();
  tape.y = -0.06 + 1.12 * k; tape.a = Math.min(1, Math.sin(k * Math.PI) * 1.6); bandAt(tape.y, tape.a * 0.55);
  if (redraw) streaks(band, (y) => 0.09 * Math.sin(y * Math.PI));
}