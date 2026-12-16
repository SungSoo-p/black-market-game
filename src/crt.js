// 브라운관(CRT) 공포 연출. 오버레이는 모두 pointer-events:none, 게임 로직과는 setRisk/burst/shake 세 함수로만 연결된다.
const noiseW = 384, noiseH = 216; // 필름 그레인처럼 촘촘하게 (예전 160×90은 큰 사각형으로 보였다)
let root, noiseCv, noiseCtx, noiseImg, noiseU32, tear, app;
let level = 0, timer = null, burstUntil = 0, tearTimer = null, shakeTimer = null;
const rs = document.documentElement.style;

export function initCrt() {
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
  setRisk(0);
}

function drawNoise() {
  for (let i = 0; i < noiseU32.length; i++) { const v = (Math.random() * 200) | 0; noiseU32[i] = 0xff000000 | (v << 16) | (v << 8) | v; }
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
export function burst(ms = 150) {
  burstUntil = performance.now() + ms; root.classList.add('burst'); drawNoise(); runNoise(true);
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

// 배럴 왜곡(볼록 화면): 3D 셰이더(k)와 같은 식으로 변위 맵을 만들어 SVG 필터에 넣는다. 화면 크기가 바뀔 때만 재생성.
// 글자가 깨지지 않게: 맵은 실제 화면 픽셀 해상도로 만들고(작은 맵을 늘리면 칸마다 변위가 계단처럼 튀어 글자가 끊긴다),
// 8비트 값의 범위는 베젤 안쪽(r² ≤ 1.3)에서 실제로 쓰는 최대 변위에만 맞춰 한 단계를 1픽셀보다 작게 한다.
export function updateBarrelMap(k = 0.09, fid = 'crt-barrel', mid = 'barrel-map') {
  const W = innerWidth, H = innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
  const mw = Math.max(2, Math.round(W * dpr)), mh = Math.max(2, Math.round(H * dpr));
  const R2 = 1.3, scale = 2 * k * R2 * Math.max(W, H) / 2 + 2; // 쓰는 최대 변위의 2배 (베젤에 가려지는 모서리는 잘라 낸다)
  const cv = document.createElement('canvas'); cv.width = mw; cv.height = mh;
  const g = cv.getContext('2d'), img = g.createImageData(mw, mh), d = img.data;
  for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
    const cx = (x + 0.5) / mw * 2 - 1, cy = (y + 0.5) / mh * 2 - 1, r2 = cx * cx + cy * cy;
    const dx = cx * k * r2 * W / 2, dy = cy * k * r2 * H / 2, i = (y * mw + x) * 4;
    d[i] = Math.round(Math.min(1, Math.max(0, 0.5 + dx / scale)) * 255);
    d[i + 1] = Math.round(Math.min(1, Math.max(0, 0.5 + dy / scale)) * 255);
    d[i + 2] = 0; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const f = document.getElementById(fid), m = document.getElementById(mid);
  for (const el of [f, m]) { el.setAttribute('width', W); el.setAttribute('height', H); }
  m.setAttribute('href', cv.toDataURL());
  f.querySelector('feDisplacementMap').setAttribute('scale', scale.toFixed(1));
}
