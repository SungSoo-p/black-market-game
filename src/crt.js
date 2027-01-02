// 브라운관(CRT) 공포 연출. 오버레이는 모두 pointer-events:none, 게임 로직과는 setRisk/burst/shake 세 함수로만 연결된다.
import { uiZ } from './mobile.js';
const noiseW = 384, noiseH = 216; // 필름 그레인처럼 촘촘하게 (예전 160×90은 큰 사각형으로 보였다)
let root, noiseCv, noiseCtx, noiseImg, noiseU32, tear, app;
let level = 0, timer = null, burstUntil = 0, tearTimer = null, shakeTimer = null;
const rs = document.documentElement.style;

export function initCrt() {   // 만든 오버레이를 돌려준다(vhs.js가 띠를 얹는다)
  app = document.getElementById('app');
  root = document.createElement('div');
  root.id = 'crt';
  root.innerHTML = '<canvas class="crt-noise"></canvas><div class="crt-scan"></div><div class="crt-vig"></div><div class="crt-tear"></div>';
  document.body.appendChild(root);
  noiseCv = root.querySelector('.crt-noise'); tear = root.querySelector('.crt-tear');
  noiseCv.width = noiseW; noiseCv.height = noiseH;
  noiseCtx = noiseCv.getContext('2d');
  noiseImg = noiseCtx.createImageData(noiseW, noiseH);
  noiseU32 = new Uint32Array(noiseImg.data.buffer);
  setRisk(0); return root;
}

function drawNoise() {   // 비디오테이프 잡음: 같은 밝기가 가로로 몇 칸씩 이어진다
  for (let i = 0, v = 0; i < noiseU32.length; i++) { if (Math.random() < 0.35) v = (Math.random() * 200) | 0; noiseU32[i] = 0xff000000 | (v << 16) | (v << 8) | v; }
  noiseCtx.putImageData(noiseImg, 0, 0);
}
// 노이즈는 필요할 때만 약 12fps로 갱신 (저사양 배려)
function runNoise(on) {
  if (on && !timer) timer = setInterval(() => { drawNoise(); if (burstUntil && performance.now() > burstUntil) endBurst(); }, 80);
  else if (!on && timer) { clearInterval(timer); timer = null; }
}

// 위험도 0~100 → 단계 0(안정) / 1(40~79 경고) / 2(80+ 위급)
export function setRisk(risk) {
  const lv = risk >= 80 ? 2 : risk >= 40 ? 1 : 0;
  const k = lv === 0 ? 0 : lv === 1 ? (risk - 40) / 40 : Math.min(1, (risk - 80) / 20);
  rs.setProperty('--noise', lv === 0 ? 0 : lv === 1 ? 0.04 + k * 0.1 : 0.13 + k * 0.14);
  rs.setProperty('--ca', lv === 0 ? '0px' : lv === 1 ? 1 + k + 'px' : 2.5 + k * 1.5 + 'px');
  rs.setProperty('--caA', lv === 0 ? 0 : lv === 1 ? 0.35 : 0.6);
  if (lv === level) return;
  level = lv;
  root.dataset.lv = lv; app.classList.toggle('crt-wobble', lv === 2);
  runNoise(lv > 0 || burstUntil > 0);
  if (lv === 2) scheduleTear(); else { clearTimeout(tearTimer); tear.style.display = 'none'; app.classList.remove('crt-glitch'); }
}

// 가로줄 찢김(트래킹 에러): 위급 단계에서 불규칙하게 발생
function scheduleTear() {
  clearTimeout(tearTimer);
  tearTimer = setTimeout(() => {
    if (level !== 2) return;
    tear.style.top = Math.random() * 90 + '%'; tear.style.height = 6 + Math.random() * 34 + 'px'; tear.style.display = 'block';
    app.classList.add('crt-glitch');
    setTimeout(() => { tear.style.display = 'none'; app.classList.remove('crt-glitch'); }, 90 + Math.random() * 110);
    scheduleTear();
  }, 900 + Math.random() * 2600);
}

// 화면 전환용 강한 노이즈 플래시
export function burst(ms = 150, soft = false) {   // soft: 뒤의 움직임이 보이게 옅게
  burstUntil = performance.now() + ms; root.classList.add('burst'); root.classList.toggle('soft', soft); drawNoise(); runNoise(true);
  setTimeout(() => { if (performance.now() >= burstUntil) endBurst(); }, ms + 30);
}
function endBurst() { burstUntil = 0; root.classList.remove('burst'); runNoise(level > 0); }

// 짧은 화면 흔들림 (고위험 종목 매수 · 상장)
export function shake(ms = 200) {
  app.classList.remove('crt-shake'); void app.offsetWidth; app.classList.add('crt-shake');
  clearTimeout(shakeTimer); shakeTimer = setTimeout(() => app.classList.remove('crt-shake'), ms);
}

// 타이틀 화면: 약한 상시 노이즈
export function titleMode(on) { root.classList.toggle('title', on); runNoise(on || level > 0 || burstUntil > 0); if (on) drawNoise(); }

// 거래 화면·CCTV·타이틀을 두르는 브라운관 앞틀. 유리 테두리가 화면 휨과 같은 곡선이라(k가 SCREEN_BEND보다 작다) 글자를 가리지 않는다.
// 플라스틱 앞면 → 유리 쪽으로 꺾여 들어가는 턱 → 유리에 지는 턱 그림자를, 위에서 내려오는 빛으로 픽셀마다 계산해 한 번만 그린다(크기가 바뀔 때만).
export function drawBezel(cv, k = 0.042) {
  const W = innerWidth, H = innerHeight, s = Math.min(window.devicePixelRatio || 1, 1.25), w = Math.round(W * s), h = Math.round(H * s);   // 부드러운 명암뿐이라 고해상도 화면에서도 1.25배면 충분하다
  if (cv.width === w && cv.height === h) return;
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d'), img = g.createImageData(w, h), px = img.data, L = Math.max(7, W * 0.0085), R = W * 0.032, mx = (W * 0.055 + L * 4) * s, my = (H * 0.055 + L * 4) * s;
  const step = (a, b, v) => { const q = Math.min(1, Math.max(0, (v - a) / (b - a))); return q * q * (3 - 2 * q); };
  const [lx, ly, lz] = [-0.2, -0.76, 0.62], [hx, hy, hz] = [-0.11, -0.42, 0.9];   // 빛(위 왼쪽 앞), 반사 방향
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x > mx && x < w - mx && y > my && y < h - my) { x = Math.ceil(w - mx); continue; }
    const cx = (x + 0.5) / w * 2 - 1, cy = (y + 0.5) / h * 2 - 1, f = 1 + k * (cx * cx + cy * cy);
    const qx = (Math.abs(cx * f) - 1) * W / 2 + R, qy = (Math.abs(cy * f) - 1) * H / 2 + R, ax = Math.max(qx, 0), ay = Math.max(qy, 0), len = Math.hypot(ax, ay);
    const e = len + Math.min(Math.max(qx, qy), 0) - R, nx = Math.sign(cx) * (len ? ax / len : qx > qy ? 1 : 0), ny = Math.sign(cy) * (len ? ay / len : qx > qy ? 0 : 1);   // e: 유리 끝에서 잰 거리(+ 틀, − 유리), n: 바깥 방향
    const shade = e > 0 ? 1 : Math.exp(e / L / 1.3) * (0.62 - 0.33 * ny), cov = Math.min(1, Math.max(0, e * s + 0.5)), i = (y * w + x) * 4;
    let r = 0, gr = 0, b = 0;
    if (cov > 0) {
      const q = Math.max(0, e) / L, sl = 0.55 * step(2.2, 6, q) - 1.8 * (1 - step(0.55, 1.3, q)), m = 1 / Math.hypot(sl, 1), vx = nx * sl * m, vy = ny * sl * m;
      const dif = Math.max(0, vx * lx + vy * ly + m * lz), sp = Math.max(0, vx * hx + vy * hy + m * hz) ** 60, deep = 0.35 + 0.65 * step(0, 0.9, q), grain = 1 + (Math.random() - 0.5) * 0.2, lit = (0.2 + dif * 0.75) * deep * grain, glow = Math.exp(-q * 2.4) * 11;
      r = 40 * lit + sp * 15 + glow * 0.45; gr = 44 * lit + sp * 18 + glow; b = 41 * lit + sp * 16 + glow * 0.75;
    }
    const a = cov + (1 - cov) * (e > 0 ? 0 : shade); if (a <= 0.004) continue;
    px[i] = r * cov / a; px[i + 1] = gr * cov / a; px[i + 2] = b * cov / a; px[i + 3] = a * 255;
  }
  g.putImageData(img, 0, 0); g.scale(s, s);
  // 아래 틀 오른쪽: 전원 불빛과 조절 단추
  const by = H - H * 0.0155; for (let i = 0; i < 3; i++) { const bx = W * 0.865 + i * 17; g.fillStyle = '#0b0d0c'; g.fillRect(bx, by - 2.5, 11, 5); g.fillStyle = 'rgba(150,165,156,.35)'; g.fillRect(bx, by + 2.5, 11, 1); }
  const lx0 = W * 0.865 + 66, led = g.createRadialGradient(lx0, by, 0, lx0, by, 9); led.addColorStop(0, 'rgba(190,255,214,1)'); led.addColorStop(0.18, 'rgba(60,255,130,.9)'); led.addColorStop(0.35, 'rgba(40,220,110,.25)'); led.addColorStop(1, 'rgba(40,220,110,0)'); g.fillStyle = led; g.fillRect(lx0 - 9, by - 9, 18, 18);
}

// 배럴 왜곡(볼록 화면): 3D 셰이더(k)와 같은 식으로 변위 맵을 만들어 SVG 필터에 넣는다. 화면 크기가 바뀔 때만 재생성.
// 글자가 깨지지 않게: SVG 변위는 가장 가까운 픽셀 하나만 집어 와서 한 번만 밀면 획과 테두리가 1픽셀씩 끊긴다. 조금씩 어긋나게 네 번 밀어 평균 낸다(TAPS). 1픽셀을 꽉 채워 어긋나면 '블'처럼 가로획이 촘촘한 글자가 뭉개지고 0.6배면 1366×768에서 끊김이 남아 0.75배로 정했다.
// 느려지지 않게: 브라우저는 맵 그림을 매 프레임 통째로 복사한다(화면 크기 맵이면 1920×1080에서 한 장에 16ms). MAP_CELL마다 한 점만 적고 필터가 늘려 쓰게 한다.
// 8비트 한 단계(step)는 0.5픽셀이고, 최대 변위(reach: 가장자리 변위의 몇 배까지 담나)가 넘치는 화면에서만 키운다. 단계가 1픽셀에 가까워질수록 결이 보인다.
const MAP_CELL = 8, TAPS = [[-3, 1], [-1, -3], [1, 3], [3, -1]].map((t) => t.map((v) => v / 8 * 0.75));
export function updateBarrelMap(k = 0.09, fid = 'crt-barrel', reach = 1.3) {
  const W = innerWidth / uiZ, H = innerHeight / uiZ, dpr = Math.min((window.devicePixelRatio || 1) * uiZ, 2), nx = Math.ceil(W / MAP_CELL) + 1, ny = Math.ceil(H / MAP_CELL) + 1;
  const step = Math.max(0.5, (k * reach * Math.max(W, H) * dpr / 2 + 1) / 127), jit = Math.max(1, step);
  const cv = document.createElement('canvas'); cv.width = nx; cv.height = ny;
  const g = cv.getContext('2d'), img = g.createImageData(nx, ny), d = img.data, enc = (v) => Math.round(v / step + 127.5);   // 범위를 벗어난 값은 0~255로 잘린다
  const maps = TAPS.map(([jx, jy], t) => {
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const cx = i * MAP_CELL / W * 2 - 1, cy = j * MAP_CELL / H * 2 - 1, r2 = cx * cx + cy * cy, a = (j * nx + i) * 4;
      d[a] = enc(cx * k * r2 * W * dpr / 2 + jx * jit); d[a + 1] = enc(cy * k * r2 * H * dpr / 2 + jy * jit); d[a + 3] = 255;
    }
    g.putImageData(img, 0, 0);   // 맵의 픽셀 한가운데가 0, MAP_CELL, 2×MAP_CELL…에 오게 반 칸 밖에서 시작한다
    return `<feImage x="${-MAP_CELL / 2}" y="${-MAP_CELL / 2}" width="${nx * MAP_CELL}" height="${ny * MAP_CELL}" preserveAspectRatio="none" result="m${t}" href="${cv.toDataURL()}"/><feDisplacementMap in="SourceGraphic" in2="m${t}" scale="${step * 255 / dpr}" xChannelSelector="R" yChannelSelector="G" result="d${t}"/>`;
  });
  const mix = (a, b, r) => `<feComposite in="${a}" in2="${b}" operator="arithmetic" k1="0" k2=".5" k3=".5" k4="0" result="${r}"/>`;
  const f = document.getElementById(fid); f.setAttribute('width', W); f.setAttribute('height', H);
  f.innerHTML = maps.join('') + mix('d0', 'd2', 'e0') + mix('d1', 'd3', 'e1') + mix('e0', 'e1', 'e2');
}
