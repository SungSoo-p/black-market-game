// 절차적(코드로 그리는) 텍스처. 외부 이미지 없이 Canvas 2D로 한 번만 생성해 재사용한다.
// 각 텍스처는 1장 = 실제 1m 기준 타일. map(색) + bump(요철, 같은 캔버스의 명암 사용) + 필요 시 rough(젖은 바닥 등).
import * as THREE from 'three';

let seed = 1337;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const R = (a, b) => a + rnd() * (b - a);

function cv(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
// 미세한 얼룩·입자 (밝기 ±)
function grain(g, w, h, n, a, size = 2) {
  for (let i = 0; i < n; i++) {
    const v = rnd() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${v},${v},${v},${R(0, a)})`;
    g.fillRect(R(0, w), R(0, h), R(0.5, size), R(0.5, size));
  }
}
// 물 얼룩·곰팡이: 테두리가 진한 원형 번짐
function stains(g, w, h, n, rgb, a, rMin, rMax) {
  for (let i = 0; i < n; i++) {
    const x = R(0, w), y = R(0, h), r = R(rMin, rMax);
    const gr = g.createRadialGradient(x, y, r * 0.2, x, y, r);
    gr.addColorStop(0, `rgba(${rgb},${a * 0.4})`); gr.addColorStop(0.8, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r, r * R(0.6, 1.2), R(0, 3), 0, Math.PI * 2); g.fill();
  }
}
// 위에서 아래로 흘러내린 자국
function drips(g, w, h, n, rgb, a) {
  for (let i = 0; i < n; i++) {
    const x = R(0, w), y = R(-h * 0.2, h * 0.6), len = R(h * 0.1, h * 0.6), wd = R(1, 5);
    const gr = g.createLinearGradient(0, y, 0, y + len);
    gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr; g.fillRect(x, y, wd, len);
  }
}
// 나뭇결 (가로 방향 물결선)
function woodGrain(g, x, y, w, h, base, dark, n) {
  g.fillStyle = base; g.fillRect(x, y, w, h);
  for (let i = 0; i < n; i++) {
    g.strokeStyle = `rgba(${dark},${R(0.08, 0.35)})`; g.lineWidth = R(0.5, 2);
    const yy = y + R(0, h), amp = R(0.5, 3), f = R(0.01, 0.05), ph = R(0, 6);
    g.beginPath(); g.moveTo(x, yy);
    for (let xx = 0; xx <= w; xx += 6) g.lineTo(x + xx, yy + Math.sin(xx * f + ph) * amp);
    g.stroke();
  }
}

// ── 벽지: 낡은 다마스크 무늬 + 세로 줄 + 얼룩 + 위·아래 그을음 (이미지 2 분위기)
function wallpaper() {
  const S = 512, [c, g] = cv(S);
  g.fillStyle = '#3d3f35'; g.fillRect(0, 0, S, S);
  for (let x = 0; x < S; x += 64) { g.fillStyle = 'rgba(255,240,200,0.035)'; g.fillRect(x, 0, 30, S); }
  g.strokeStyle = 'rgba(190,175,130,0.13)'; g.lineWidth = 2.5;
  for (let y = 0; y < S; y += 128) for (let x = 0; x < S; x += 128) {
    const ox = (y / 128) % 2 ? 64 : 0, cx = x + ox + 32, cy = y + 64;
    g.beginPath(); g.ellipse(cx, cy, 18, 40, 0, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(cx, cy - 52); g.bezierCurveTo(cx + 30, cy - 30, cx + 30, cy + 30, cx, cy + 52);
    g.moveTo(cx, cy - 52); g.bezierCurveTo(cx - 30, cy - 30, cx - 30, cy + 30, cx, cy + 52); g.stroke();
    g.beginPath(); g.arc(cx, cy, 6, 0, Math.PI * 2); g.stroke();
  }
  grain(g, S, S, 9000, 0.06);
  stains(g, S, S, 7, '60,45,20', 0.22, 20, 90);
  drips(g, S, S, 30, '25,20,10', 0.25);
  return { map: tex(c), bump: tex(c, false) };
}

// ── 징두리 판벽: 짙은 나무 + 액자형 판 (하단 1m)
function wainscot() {
  const W = 512, H = 512, [c, g] = cv(W, H);
  woodGrain(g, 0, 0, W, H, '#2b1c12', '10,6,3', 140);
  for (let i = 0; i < 2; i++) {
    const x = 26 + i * 256, y = 60, w = 204, h = 380;
    g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 8; g.strokeRect(x, y, w, h);
    g.strokeStyle = 'rgba(150,110,70,0.25)'; g.lineWidth = 3; g.strokeRect(x + 7, y + 7, w - 14, h - 14);
  }
  grain(g, W, H, 4000, 0.07);
  stains(g, W, H, 4, '0,0,0', 0.25, 30, 80);
  return { map: tex(c), bump: tex(c, false) };
}

// ── 바닥: 낡은 마룻바닥(쪽마루) + 때·긁힘
function parquet() {
  const S = 512, [c, g] = cv(S), pw = 64;
  for (let col = 0; col < S / pw; col++) {
    let y = -R(0, 200);
    while (y < S) {
      const len = R(140, 300), t = R(0.75, 1.15);
      const base = `rgb(${Math.round(62 * t)},${Math.round(42 * t)},${Math.round(27 * t)})`;
      woodGrain(g, col * pw, y, pw, len, base, '15,8,4', 10);
      g.fillStyle = 'rgba(0,0,0,0.75)'; g.fillRect(col * pw, y, pw, 2); g.fillRect(col * pw, y, 2, len);
      y += len;
    }
  }
  grain(g, S, S, 9000, 0.08);
  stains(g, S, S, 6, '10,8,6', 0.35, 30, 110);
  for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(200,180,150,${R(0.03, 0.09)})`; g.lineWidth = 1; g.beginPath(); const x = R(0, S), y = R(0, S); g.moveTo(x, y); g.lineTo(x + R(-60, 60), y + R(-20, 20)); g.stroke(); }
  return { map: tex(c), bump: tex(c, false) };
}

// ── 천장: 얼룩진 석고 텍스 타일
function ceiling() {
  const S = 512, [c, g] = cv(S);
  g.fillStyle = '#6b6a62'; g.fillRect(0, 0, S, S);
  grain(g, S, S, 14000, 0.12, 2);
  stains(g, S, S, 6, '95,70,30', 0.35, 30, 120);
  g.strokeStyle = 'rgba(20,20,18,0.8)'; g.lineWidth = 5;
  for (let i = 0; i <= S; i += 256) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, S); g.moveTo(0, i); g.lineTo(S, i); g.stroke(); }
  return { map: tex(c), bump: tex(c, false) };
}

// ── 복도 벽: 더러운 소형 타일 + 녹물 자국 (이미지 1 분위기)
function tiles() {
  const S = 512, [c, g] = cv(S), n = 8, ts = S / n;
  g.fillStyle = '#141814'; g.fillRect(0, 0, S, S);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = R(0.75, 1.1);
    g.fillStyle = `rgb(${Math.round(70 * v)},${Math.round(78 * v)},${Math.round(72 * v)})`;
    g.fillRect(x * ts + 3, y * ts + 3, ts - 6, ts - 6);
    const gr = g.createLinearGradient(x * ts, y * ts, x * ts + ts, y * ts + ts);
    gr.addColorStop(0, 'rgba(255,255,255,0.08)'); gr.addColorStop(1, 'rgba(0,0,0,0.15)');
    g.fillStyle = gr; g.fillRect(x * ts + 3, y * ts + 3, ts - 6, ts - 6);
    if (rnd() < 0.06) { g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(x * ts + 3, y * ts + 3, ts - 6, ts - 6); } // 깨진 타일
  }
  grain(g, S, S, 8000, 0.1);
  drips(g, S, S, 50, '45,28,12', 0.35);
  stains(g, S, S, 8, '10,14,8', 0.4, 30, 110);
  return { map: tex(c), bump: tex(c, false) };
}

// ── 복도 바닥: 젖은 콘크리트 + 웅덩이 (rough 맵: 어두울수록 매끈 = 반사광)
function wetConcrete() {
  const S = 512, [c, g] = cv(S), [rc, rg] = cv(S);
  g.fillStyle = '#1d1f1c'; g.fillRect(0, 0, S, S);
  grain(g, S, S, 20000, 0.14, 2.5);
  stains(g, S, S, 10, '5,6,4', 0.5, 30, 120);
  rg.fillStyle = '#d8d8d8'; rg.fillRect(0, 0, S, S);
  for (let i = 0; i < 9; i++) { // 웅덩이
    const x = R(0, S), y = R(0, S), r = R(30, 110);
    const gr = rg.createRadialGradient(x, y, r * 0.3, x, y, r);
    gr.addColorStop(0, 'rgba(15,15,15,1)'); gr.addColorStop(1, 'rgba(15,15,15,0)');
    rg.fillStyle = gr; rg.beginPath(); rg.ellipse(x, y, r * 1.4, r, R(0, 3), 0, Math.PI * 2); rg.fill();
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(x, y, r, r * 0.7, R(0, 3), 0, Math.PI * 2); g.fill();
  }
  return { map: tex(c), bump: tex(c, false), rough: tex(rc, false) };
}

// ── 페인트 벗겨진 금속 + 녹 (사물함·배관·라디에이터)
function metal() {
  const S = 512, [c, g] = cv(S);
  g.fillStyle = '#4a5550'; g.fillRect(0, 0, S, S);
  grain(g, S, S, 9000, 0.08);
  for (let i = 0; i < 80; i++) { g.strokeStyle = `rgba(220,220,210,${R(0.03, 0.12)})`; g.lineWidth = R(0.5, 1.5); g.beginPath(); const x = R(0, S), y = R(0, S); g.moveTo(x, y); g.lineTo(x + R(-40, 40), y + R(-6, 6)); g.stroke(); }
  stains(g, S, S, 10, '95,45,15', 0.45, 6, 40);
  drips(g, S, S, 40, '90,40,12', 0.4);
  return { map: tex(c), bump: tex(c, false) };
}

// ── 문: 짙은 나무 + 세로 판넬 2개 (문 한 장 = 텍스처 한 장)
function door() {
  const W = 256, H = 512, [c, g] = cv(W, H);
  woodGrain(g, 0, 0, W, H, '#2e1d12', '8,4,2', 90);
  for (const [x, y, w, h] of [[30, 34, 196, 190], [30, 262, 196, 220]]) {
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, y, w, h);
    g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 6; g.strokeRect(x, y, w, h);
    g.strokeStyle = 'rgba(160,120,80,0.2)'; g.lineWidth = 2; g.strokeRect(x + 6, y + 6, w - 12, h - 12);
  }
  grain(g, W, H, 3000, 0.08);
  stains(g, W, H, 3, '0,0,0', 0.3, 20, 60);
  const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  const b = tex(c, false); b.wrapS = b.wrapT = THREE.ClampToEdgeWrapping;
  return { map: t, bump: b };
}

// ── 퉁퉁퉁사후르 피부: 주황 나무 + 결 + 얼굴 주름(정면 UV 기준 위치)
function skin() {
  const S = 512, [c, g] = cv(S);
  const gr = g.createLinearGradient(0, 0, 0, S);
  gr.addColorStop(0, '#2b1209'); gr.addColorStop(1, '#0f0603');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 70; i++) { // 세로 나뭇결
    g.strokeStyle = `rgba(0,0,0,${R(0.15, 0.5)})`; g.lineWidth = R(0.6, 2.2);
    const x = R(0, S), amp = R(1, 5), f = R(0.01, 0.03), ph = R(0, 6);
    g.beginPath(); g.moveTo(x, 0); for (let y = 0; y <= S; y += 8) g.lineTo(x + Math.sin(y * f + ph) * amp, y); g.stroke();
  }
  grain(g, S, S, 7000, 0.08);
  for (let i = 0; i < 22; i++) { // 그을린 균열: 속에서 희미한 불씨가 비친다
    g.strokeStyle = `rgba(190,40,10,${R(0.15, 0.45)})`; g.lineWidth = R(0.6, 1.6); g.beginPath();
    let x = R(0, S), y = R(0, S); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += R(-18, 18); y += R(8, 30); g.lineTo(x, y); } g.stroke();
  }
  // 얼굴 주름: v(아래→위)를 캔버스 y(위→아래)로 변환. 이마(v .88~.97), 미간, 팔자 주름
  const Y = (v) => (1 - v) * S, X = (u) => u * S;
  g.strokeStyle = 'rgba(0,0,0,0.85)'; g.lineCap = 'round';
  for (const v of [0.885, 0.915, 0.945]) { g.lineWidth = 3; g.beginPath(); g.moveTo(X(0.2), Y(v)); g.quadraticCurveTo(X(0.5), Y(v + 0.02), X(0.8), Y(v)); g.stroke(); }
  g.lineWidth = 4; g.beginPath(); g.moveTo(X(0.46), Y(0.84)); g.lineTo(X(0.48), Y(0.78)); g.moveTo(X(0.54), Y(0.84)); g.lineTo(X(0.52), Y(0.78)); g.stroke();
  g.lineWidth = 5; g.beginPath(); g.moveTo(X(0.38), Y(0.64)); g.quadraticCurveTo(X(0.28), Y(0.55), X(0.3), Y(0.4)); g.moveTo(X(0.62), Y(0.64)); g.quadraticCurveTo(X(0.72), Y(0.55), X(0.7), Y(0.4)); g.stroke();
  g.lineWidth = 3; g.beginPath(); g.moveTo(X(0.3), Y(0.78)); g.quadraticCurveTo(X(0.36), Y(0.72), X(0.44), Y(0.73)); g.moveTo(X(0.7), Y(0.78)); g.quadraticCurveTo(X(0.64), Y(0.72), X(0.56), Y(0.73)); g.stroke(); // 눈 밑 다크서클
  const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  const b = tex(c, false); b.wrapS = b.wrapT = THREE.ClampToEdgeWrapping;
  return { map: t, bump: b };
}

// ── 빛 번짐(가짜 볼류메트릭)·바닥 그림자용 원형 그라데이션
export function radial(inner, outer, size = 128) {
  const [c, g] = cv(size), h = size / 2;
  const gr = g.createRadialGradient(h, h, 0, h, h, h);
  gr.addColorStop(0, inner); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// 빛 기둥(원뿔) 세로 그라데이션: 위가 밝고 아래로 사라짐
export function beam() {
  const [c, g] = cv(8, 128);
  const gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 8, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function makeTextures() {
  seed = 1337; // 매번 같은 모습
  return { wallpaper: wallpaper(), wainscot: wainscot(), parquet: parquet(), ceiling: ceiling(), tiles: tiles(),
    concrete: wetConcrete(), metal: metal(), door: door(), skin: skin() };
}
