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

// 색 캔버스와 같은 크기의 높이(요철)·거칠기 캔버스: 회색 바탕에서 시작
function grayCv(S, v, H = S) { const [c, g] = cv(S, H); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, 0, S, H); return [c, g]; }
const gray = (v, a = 1) => `rgba(${v},${v},${v},${a})`;

// ── 벽지: 낡은 다마스크 무늬 + 이음매(0.5m) + 물 얼룩·곰팡이. (반복되면 티 나는 큰 특징물은 넣지 않는다) 요철은 종이 섬유·이음매·기포, 광택은 얼룩이 더 거칠다.
function wallpaper() {
  const S = 512, [c, g] = cv(S), [hc, h] = grayCv(S, 128), [rc, r] = grayCv(S, 205);
  g.fillStyle = '#3d3f35'; g.fillRect(0, 0, S, S);
  for (let x = 0; x < S; x += 64) { g.fillStyle = 'rgba(255,240,200,0.035)'; g.fillRect(x, 0, 30, S); }
  g.strokeStyle = 'rgba(190,175,130,0.13)'; g.lineWidth = 2.5; h.strokeStyle = gray(150, 0.5); h.lineWidth = 2.5;
  for (let y = 0; y < S; y += 128) for (let x = 0; x < S; x += 128) {
    const ox = (y / 128) % 2 ? 64 : 0, cx = x + ox + 32, cy = y + 64;
    for (const k of [g, h]) {   // 다마스크: 색으로 인쇄 + 살짝 도톰한 엠보싱
      k.beginPath(); k.ellipse(cx, cy, 18, 40, 0, 0, Math.PI * 2); k.stroke();
      k.beginPath(); k.moveTo(cx, cy - 52); k.bezierCurveTo(cx + 30, cy - 30, cx + 30, cy + 30, cx, cy + 52);
      k.moveTo(cx, cy - 52); k.bezierCurveTo(cx - 30, cy - 30, cx - 30, cy + 30, cx, cy + 52); k.stroke();
      k.beginPath(); k.arc(cx, cy, 6, 0, Math.PI * 2); k.stroke();
    }
  }
  grain(g, S, S, 9000, 0.06); grain(h, S, S, 16000, 0.18, 2);
  for (const x of [0, 256]) {   // 벽지 이음매: 살짝 겹쳐 붙은 턱 + 그림자
    g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(x, 0, 2, S); g.fillStyle = 'rgba(255,240,210,0.06)'; g.fillRect(x + 2, 0, 2, S);
    h.fillStyle = gray(60); h.fillRect(x, 0, 2, S); h.fillStyle = gray(185); h.fillRect(x + 2, 0, 3, S);
  }
  for (let i = 0; i < 9; i++) {   // 습기로 부푼 기포
    const x = R(0, S), y = R(0, S), rr = R(6, 18), gr = h.createRadialGradient(x, y, 0, x, y, rr);
    gr.addColorStop(0, gray(210, 0.9)); gr.addColorStop(1, gray(128, 0)); h.fillStyle = gr; h.beginPath(); h.arc(x, y, rr, 0, 7); h.fill();
  }
  stains(g, S, S, 7, '60,45,20', 0.22, 20, 90);
  for (let i = 0; i < 260; i++) { const x = R(0, S), y = S - R(0, 120) * R(0, 1); g.fillStyle = `rgba(12,14,8,${R(0.15, 0.5)})`; g.beginPath(); g.arc(x, y, R(0.5, 2.2), 0, 7); g.fill(); } // 곰팡이 점
  drips(g, S, S, 30, '25,20,10', 0.25); drips(r, S, S, 30, '250,250,250', 0.4);
  return { map: tex(c), bump: tex(hc, false), rough: tex(rc, false) };
}

// ── 징두리 판벽: 짙은 나무 + 액자형 판 (하단 1m). 요철: 판 둘레 홈과 볼록한 경사면.
function wainscot() {
  const W = 512, H = 512, [c, g] = cv(W, H), [hc, h] = grayCv(W, 140, H);
  woodGrain(g, 0, 0, W, H, '#2b1c12', '10,6,3', 140);
  for (let i = 0; i < 2; i++) {
    const x = 26 + i * 256, y = 60, w = 204, hh = 380;
    g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 8; g.strokeRect(x, y, w, hh);
    g.strokeStyle = 'rgba(150,110,70,0.25)'; g.lineWidth = 3; g.strokeRect(x + 7, y + 7, w - 14, hh - 14);
    h.strokeStyle = gray(40); h.lineWidth = 8; h.strokeRect(x, y, w, hh);           // 홈
    h.strokeStyle = gray(200); h.lineWidth = 5; h.strokeRect(x + 7, y + 7, w - 14, hh - 14); // 볼록한 판 가장자리
    h.fillStyle = gray(175); h.fillRect(x + 10, y + 10, w - 20, hh - 20);
  }
  grain(g, W, H, 4000, 0.07); grain(h, W, H, 6000, 0.12);
  stains(g, W, H, 4, '0,0,0', 0.25, 30, 80);
  return { map: tex(c), bump: tex(hc, false) };
}

// ── 바닥: 니스 칠한 낡은 쪽마루 + 때·긁힘. 요철: 판 사이 홈·결·긁힘. 광택: 판마다 다르고 닳은 길·얼룩은 거칠다.
function parquet() {
  const S = 512, [c, g] = cv(S), pw = 64, [hc, h] = grayCv(S, 170), [rc, r] = grayCv(S, 110);
  for (let col = 0; col < S / pw; col++) {
    let y = -R(0, 200);
    while (y < S) {
      const len = R(140, 300), t = R(0.75, 1.15);
      const base = `rgb(${Math.round(62 * t)},${Math.round(42 * t)},${Math.round(27 * t)})`;
      woodGrain(g, col * pw, y, pw, len, base, '15,8,4', 10);
      woodGrain(h, col * pw, y, pw, len, gray(Math.round(R(160, 180))), '90,90,90', 8);
      r.fillStyle = gray(Math.round(R(85, 140))); r.fillRect(col * pw, y, pw, len);
      g.fillStyle = 'rgba(0,0,0,0.75)'; g.fillRect(col * pw, y, pw, 2); g.fillRect(col * pw, y, 2, len);
      h.fillStyle = gray(20); h.fillRect(col * pw, y, pw, 3); h.fillRect(col * pw, y, 3, len);
      r.fillStyle = gray(240); r.fillRect(col * pw, y, pw, 3); r.fillRect(col * pw, y, 3, len);
      y += len;
    }
  }
  grain(g, S, S, 9000, 0.08);
  for (let i = 0; i < 5; i++) {   // 닳은 자리: 니스가 벗겨져 밝고 거칠다
    const x = R(0, S), y = R(0, S), rr = R(40, 110);
    for (const [k, col] of [[g, 'rgba(120,95,70,0.12)'], [r, gray(220, 0.6)]]) { const gr = k.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); k.fillStyle = gr; k.beginPath(); k.arc(x, y, rr, 0, 7); k.fill(); }
  }
  stains(g, S, S, 6, '10,8,6', 0.35, 30, 110); stains(r, S, S, 4, '235,235,235', 0.5, 30, 90);
  for (let i = 0; i < 60; i++) {   // 긁힘
    const x = R(0, S), y = R(0, S), dx = R(-60, 60), dy = R(-20, 20);
    g.strokeStyle = `rgba(200,180,150,${R(0.03, 0.09)})`; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + dx, y + dy); g.stroke();
    h.strokeStyle = gray(90, 0.8); h.lineWidth = 1; h.beginPath(); h.moveTo(x, y); h.lineTo(x + dx, y + dy); h.stroke();
    r.strokeStyle = gray(230, 0.8); r.lineWidth = 1.5; r.beginPath(); r.moveTo(x, y); r.lineTo(x + dx, y + dy); r.stroke();
  }
  return { map: tex(c), bump: tex(hc, false), rough: tex(rc, false) };
}

// ── 천장: 얼룩진 석고 흡음 텍스 (벌레 먹은 듯한 홈·바늘구멍). 격자 틀(T-bar)은 office.js에서 입체로 만든다.
function ceiling() {
  const S = 512, [c, g] = cv(S), [hc, h] = grayCv(S, 190);
  g.fillStyle = '#6b6a62'; g.fillRect(0, 0, S, S);
  grain(g, S, S, 14000, 0.12, 2);
  for (let i = 0; i < 900; i++) {   // 구불구불한 홈
    const x = R(0, S), y = R(0, S), a = R(0, 6.3), l = R(3, 11), x2 = x + Math.cos(a) * l, y2 = y + Math.sin(a) * l;
    g.strokeStyle = `rgba(30,30,26,${R(0.25, 0.55)})`; g.lineWidth = R(1, 2); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + R(-4, 4), y + R(-4, 4), x2, y2); g.stroke();
    h.strokeStyle = gray(70); h.lineWidth = 2; h.beginPath(); h.moveTo(x, y); h.quadraticCurveTo(x + R(-4, 4), y + R(-4, 4), x2, y2); h.stroke();
  }
  for (let i = 0; i < 1400; i++) { const x = R(0, S), y = R(0, S); g.fillStyle = 'rgba(25,25,22,0.5)'; g.fillRect(x, y, 1.5, 1.5); h.fillStyle = gray(40); h.fillRect(x, y, 2, 2); } // 바늘구멍
  stains(g, S, S, 6, '95,70,30', 0.35, 30, 120);
  return { map: tex(c), bump: tex(hc, false) };
}

// ── 복도 벽: 더러운 소형 타일 + 녹물 자국 (이미지 1 분위기)
function tiles() {
  const S = 512, [c, g] = cv(S), n = 8, ts = S / n, [hc, h] = grayCv(S, 40), [rc, r] = grayCv(S, 235);
  g.fillStyle = '#141814'; g.fillRect(0, 0, S, S);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = R(0.75, 1.1), px = x * ts + 3, py = y * ts + 3, w = ts - 6;
    g.fillStyle = `rgb(${Math.round(70 * v)},${Math.round(78 * v)},${Math.round(72 * v)})`;
    g.fillRect(px, py, w, w);
    const gr = g.createLinearGradient(px, py, px + w, py + w);
    gr.addColorStop(0, 'rgba(255,255,255,0.08)'); gr.addColorStop(1, 'rgba(0,0,0,0.15)');
    g.fillStyle = gr; g.fillRect(px, py, w, w);
    // 요철: 줄눈은 깊고 타일 가장자리는 둥글게 솟는다 · 광택: 유약 바른 타일은 반들, 줄눈은 거칠다
    h.fillStyle = gray(150); h.fillRect(px, py, w, w); h.fillStyle = gray(185); h.fillRect(px + 3, py + 3, w - 6, w - 6);
    r.fillStyle = gray(Math.round(R(45, 80))); r.fillRect(px + 2, py + 2, w - 4, w - 4);
    if (rnd() < 0.06) { g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(px, py, w, w); h.fillStyle = gray(70); h.fillRect(px, py, w, w); r.fillStyle = gray(240); r.fillRect(px, py, w, w); } // 깨져 떨어진 타일
    else if (rnd() < 0.12) {   // 금 간 타일
      const x0 = px + R(0, w), y0 = py; g.strokeStyle = 'rgba(0,0,0,0.6)'; h.strokeStyle = gray(60); g.lineWidth = h.lineWidth = 1.2;
      for (const k of [g, h]) { k.beginPath(); k.moveTo(x0, y0); k.lineTo(x0 + R(-12, 12), y0 + w * 0.5); k.lineTo(x0 + R(-20, 20), y0 + w); k.stroke(); }
    }
  }
  grain(g, S, S, 8000, 0.1);
  drips(g, S, S, 50, '45,28,12', 0.35); drips(r, S, S, 50, '220,220,220', 0.5);   // 녹물 자국은 광택을 죽인다
  stains(g, S, S, 8, '10,14,8', 0.4, 30, 110); stains(r, S, S, 6, '230,230,230', 0.5, 30, 100);
  return { map: tex(c), bump: tex(hc, false), rough: tex(rc, false) };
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
  // 요철: 잔 입자 + 움푹 팬 자국 + 갈라진 금 (색에도 금을 그린다)
  const [hc, h] = grayCv(S, 140);
  grain(h, S, S, 26000, 0.25, 2.5);
  for (let i = 0; i < 120; i++) { const x = R(0, S), y = R(0, S), rr = R(1, 4); h.fillStyle = gray(60); h.beginPath(); h.arc(x, y, rr, 0, 7); h.fill(); g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill(); }
  for (let i = 0; i < 6; i++) {
    let x = R(0, S), y = R(0, S); h.strokeStyle = gray(30); g.strokeStyle = 'rgba(0,0,0,0.7)'; h.lineWidth = 2; g.lineWidth = 1.3;
    h.beginPath(); g.beginPath(); h.moveTo(x, y); g.moveTo(x, y);
    for (let k = 0; k < 9; k++) { x += R(-25, 25); y += R(8, 30); h.lineTo(x, y); g.lineTo(x, y); }
    h.stroke(); g.stroke();
  }
  return { map: tex(c), bump: tex(hc, false), rough: tex(rc, false) };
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
