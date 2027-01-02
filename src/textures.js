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
// 이어 붙이는 무늬: 장 끝을 넘는 그림을 반대쪽에도 그려 경계에서 잘리지 않게 한다. (x, y)에서 r 안에 드는 그림에 쓴다
function wrapped(g, w, h, x, y, r, draw) {
  for (const ox of [0, -w, w]) for (const oy of [0, -h, h]) if (x + ox + r > 0 && x + ox - r < w && y + oy + r > 0 && y + oy - r < h) { g.save(); g.translate(ox, oy); draw(); g.restore(); }
}
// 물 얼룩·곰팡이: 테두리가 진한 울퉁불퉁한 번짐. 동그란 원판이면 벽에 붙인 스티커처럼 보인다
function stains(g, w, h, n, rgb, a, rMin, rMax, seamless = false) {
  for (let i = 0; i < n; i++) {
    const x = R(0, w), y = R(0, h), r = R(rMin, rMax), sq = R(0.6, 1.2), rot = R(0, 3);
    const edge = (k) => { g.beginPath(); for (let j = 0; j < 40; j++) { const q = j / 40 * Math.PI * 2, s = r * k * (0.86 + 0.13 * Math.sin(q * 2 + x) + 0.08 * Math.sin(q * 5 + y) + 0.045 * Math.sin(q * 11 + x + y)), u = Math.cos(q) * s, v = Math.sin(q) * s * sq; g.lineTo(x + u * Math.cos(rot) - v * Math.sin(rot), y + u * Math.sin(rot) + v * Math.cos(rot)); } g.closePath(); };
    const draw = () => {
      g.fillStyle = `rgba(${rgb},${a * 0.1})`; for (let k = 0; k < 6; k++) { edge(1 - k * 0.05); g.fill(); }
      g.strokeStyle = `rgba(${rgb},${a * 0.14})`; for (let k = 0; k < 3; k++) { g.lineWidth = r * (0.02 + k * 0.03); edge(0.9); g.stroke(); }
    };
    if (seamless) wrapped(g, w, h, x, y, r * 1.5, draw); else draw();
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
  stains(g, S, S, 5, '10,8,6', 0.16, 40, 120); stains(r, S, S, 4, '235,235,235', 0.5, 30, 90);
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

// ── 복도 바닥·천장: 젖은 콘크리트 + 웅덩이 (rough 맵: 어두울수록 매끈 = 반사광)
// 무늬의 경계가 복도 한가운데(x=0)에 온다. 문구멍은 그 자리를 정면으로 보므로 웅덩이·얼룩·금이 경계에서 잘리면 안 된다
function wetConcrete() {
  const S = 512, [c, g] = cv(S), [rc, rg] = cv(S);
  g.fillStyle = '#1d1f1c'; g.fillRect(0, 0, S, S);
  grain(g, S, S, 20000, 0.14, 2.5);
  stains(g, S, S, 10, '5,6,4', 0.5, 30, 120, true);
  rg.fillStyle = '#d8d8d8'; rg.fillRect(0, 0, S, S);
  for (let i = 0; i < 9; i++) { // 웅덩이
    const x = R(0, S), y = R(0, S), r = R(30, 110);
    const gr = rg.createRadialGradient(x, y, r * 0.3, x, y, r);
    gr.addColorStop(0, 'rgba(70,70,70,1)'); gr.addColorStop(1, 'rgba(70,70,70,0)');   // 너무 매끈하면 등이 점으로만 비쳐 고리 모양 무늬가 생긴다
    const a = R(0, 3), b = R(0, 3);
    wrapped(rg, S, S, x, y, r * 1.4, () => { rg.fillStyle = gr; rg.beginPath(); rg.ellipse(x, y, r * 1.4, r, a, 0, Math.PI * 2); rg.fill(); });
    wrapped(g, S, S, x, y, r, () => { g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(x, y, r, r * 0.7, b, 0, Math.PI * 2); g.fill(); });
  }
  // 요철: 잔 입자 + 움푹 팬 자국 + 갈라진 금 (색에도 금을 그린다)
  const [hc, h] = grayCv(S, 140);
  grain(h, S, S, 26000, 0.25, 2.5);
  for (let i = 0; i < 120; i++) { const x = R(0, S), y = R(0, S), rr = R(1, 4); h.fillStyle = gray(60); g.fillStyle = 'rgba(0,0,0,0.35)'; for (const k of [h, g]) wrapped(k, S, S, x, y, rr, () => { k.beginPath(); k.arc(x, y, rr, 0, 7); k.fill(); }); }
  for (let i = 0; i < 6; i++) {
    let x = R(0, S), y = R(0, S); const line = [[x, y]]; h.strokeStyle = gray(30); g.strokeStyle = 'rgba(0,0,0,0.7)'; h.lineWidth = 2; g.lineWidth = 1.3;
    for (let k = 0; k < 9; k++) { x += R(-25, 25); y += R(8, 30); line.push([x, y]); }
    for (const k of [h, g]) wrapped(k, S, S, ...line[0], 360, () => { k.beginPath(); for (const p of line) k.lineTo(...p); k.stroke(); });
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
  stains(g, W, H, 3, '0,0,0', 0.2, 20, 60);
  const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  const b = tex(c, false); b.wrapS = b.wrapT = THREE.ClampToEdgeWrapping;
  return { map: t, bump: b };
}

// ── 퉁퉁퉁사후르 피부: 깊게 그을린 나무. 숯이 갈라진 거북등 균열(속에서 불씨가 비침), 세로 나뭇결 홈, 옹이, 얼굴 주름.
// 색·높이(bump)·거칠기를 따로 그린다. 숯 조각은 살짝 은빛 광택, 균열 속은 거칠다. 얼굴(정면 가운데)은 덜 그을려 표정이 읽힌다.
function charWood(S, face) {
  const [c, g] = cv(S), [hc, h] = grayCv(S, 150), [rc, r] = grayCv(S, 225);
  const gr = g.createLinearGradient(0, 0, 0, S);
  gr.addColorStop(0, '#3a1b0d'); gr.addColorStop(0.5, '#25100a'); gr.addColorStop(1, '#0d0503');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  const k = face ? S / 512 : 0.8; // 팔다리(작은 캔버스)는 무늬를 상대적으로 크게
  // 얼굴 쪽은 그을음이 약하다(정면 가운데 타원)
  const charAmt = (x, y) => face ? Math.min(1, 0.25 + Math.hypot((x / S - 0.5) / 0.32, (y / S - 0.42) / 0.5) * 0.75) : 1;
  for (let i = 0; i < 90; i++) { // 세로 나뭇결 홈
    const x = R(0, S), amp = R(1, 6) * k, f = R(0.008, 0.03) / k, ph = R(0, 6), w = R(0.6, 2.4) * k;
    const path = (cx) => { cx.beginPath(); cx.moveTo(x, 0); for (let y = 0; y <= S; y += 6 * k) cx.lineTo(x + Math.sin(y * f + ph) * amp, y); cx.stroke(); };
    g.strokeStyle = `rgba(0,0,0,${R(0.2, 0.55)})`; g.lineWidth = w; path(g);
    h.strokeStyle = gray(R(60, 110)); h.lineWidth = w * 1.3; path(h);
  }
  for (let i = 0; i < (face ? 3 : 2); i++) { // 옹이: 동심 고리
    const x = R(0.1, 0.9) * S, y = R(0.05, 0.95) * S;
    if (face && Math.abs(x / S - 0.5) < 0.3 && y / S < 0.7) continue;
    for (let j = 7; j > 0; j--) {
      const rr = j * R(2.6, 3.4) * k;
      g.strokeStyle = `rgba(0,0,0,${0.25 + j * 0.04})`; g.lineWidth = 1.4 * k; g.beginPath(); g.ellipse(x, y, rr * 0.7, rr * 1.6, 0, 0, 7); g.stroke();
      h.strokeStyle = gray(j % 2 ? 95 : 185); h.lineWidth = 1.6 * k; h.beginPath(); h.ellipse(x, y, rr * 0.7, rr * 1.6, 0, 0, 7); h.stroke();
    }
    g.fillStyle = '#060201'; g.beginPath(); g.ellipse(x, y, 3 * k, 6 * k, 0, 0, 7); g.fill();
    h.fillStyle = gray(30); h.beginPath(); h.ellipse(x, y, 3 * k, 6 * k, 0, 0, 7); h.fill();
  }
  // 거북등 균열: 가로로 갈라진 줄 + 그 사이 세로 금. 숯 조각은 볼록하고 은빛 광택, 금 속은 깊고 불씨가 비친다.
  let y = R(0, 12) * k;
  while (y < S) {
    const rowH = R(20, 42) * k;
    let x = 0;
    while (x < S) {
      const w = R(34, 90) * k, a = charAmt(x + w / 2, y + rowH / 2) * (face ? 1 : 0.8);
      if (a > 0.45 && rnd() < 0.85) {
        g.fillStyle = `rgba(${R(70, 110)},${R(60, 85)},${R(55, 75)},${R(0, 0.07) * a})`; g.fillRect(x + 1, y + 1, w - 2, rowH - 2); // 숯 광택
        h.fillStyle = gray(150 + R(10, 45) * a, 0.6); h.fillRect(x + 1.5, y + 1.5, w - 3, rowH - 3);
        r.fillStyle = gray(150, 0.55 * a); r.fillRect(x + 1, y + 1, w - 2, rowH - 2);
        const crack = (x0, y0, x1, y1) => {
          // 들쭉날쭉한 금: 4토막으로 꺾이고 굵기가 제각각
          const pts = [[x0, y0]]; for (let q = 1; q < 4; q++) pts.push([x0 + (x1 - x0) * q / 4 + R(-4, 4) * k, y0 + (y1 - y0) * q / 4 + R(-4, 4) * k]); pts.push([x1, y1]);
          const lw0 = R(1.2, 3);
          for (const [cx, st, lw] of [[g, `rgba(0,0,0,${0.85 * a})`, lw0], [h, gray(15), lw0 * 1.2], [r, gray(255), lw0 * 1.1]]) {
            cx.strokeStyle = st; cx.lineWidth = lw * k; cx.beginPath(); cx.moveTo(x0, y0); for (const [px, py] of pts) cx.lineTo(px, py); cx.stroke();
          }
          if (rnd() < 0.3 * a) { g.strokeStyle = `rgba(255,${R(50, 110)},15,${R(0.25, 0.6) * a})`; g.lineWidth = 0.9 * k; g.beginPath(); g.moveTo(x0, y0); for (const [px, py] of pts) g.lineTo(px, py); g.stroke(); }
        };
        if (rnd() < 0.8) crack(x, y, x + w, y + R(-5, 5) * k);
        if (rnd() < 0.7) crack(x + w, y, x + w + R(-8, 8) * k, y + rowH);
      }
      x += w;
    }
    y += rowH;
  }
  grain(g, S, S, 6000 * k * k, 0.08); grain(h, S, S, 5000 * k * k, 0.18);
  stains(g, S, S, 4, '0,0,0', 0.35, 20 * k, 70 * k);
  if (face) { // 얼굴 주름: v(아래→위)를 캔버스 y(위→아래)로. 이마, 미간, 팔자 주름, 눈 밑. 색과 높이 모두 깊은 홈.
    const Y = (v) => (1 - v) * S, X = (u) => u * S;
    const both = (lw, draw) => { for (const [cx, st] of [[g, 'rgba(0,0,0,0.85)'], [h, gray(10)]]) { cx.strokeStyle = st; cx.lineWidth = lw; cx.lineCap = 'round'; cx.beginPath(); draw(cx); cx.stroke(); } };
    for (const v of [0.885, 0.915, 0.945]) both(3, (cx) => { cx.moveTo(X(0.2), Y(v)); cx.quadraticCurveTo(X(0.5), Y(v + 0.02), X(0.8), Y(v)); });
    both(4, (cx) => { cx.moveTo(X(0.46), Y(0.84)); cx.lineTo(X(0.48), Y(0.78)); cx.moveTo(X(0.54), Y(0.84)); cx.lineTo(X(0.52), Y(0.78)); });
    both(5, (cx) => { cx.moveTo(X(0.38), Y(0.64)); cx.quadraticCurveTo(X(0.28), Y(0.55), X(0.3), Y(0.4)); cx.moveTo(X(0.62), Y(0.64)); cx.quadraticCurveTo(X(0.72), Y(0.55), X(0.7), Y(0.4)); });
    both(3, (cx) => { cx.moveTo(X(0.3), Y(0.78)); cx.quadraticCurveTo(X(0.36), Y(0.72), X(0.44), Y(0.73)); cx.moveTo(X(0.7), Y(0.78)); cx.quadraticCurveTo(X(0.64), Y(0.72), X(0.56), Y(0.73)); });
  }
  const wrap = face ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  const out = { map: tex(c), bump: tex(hc, false), rough: tex(rc, false) };
  for (const t of Object.values(out)) t.wrapS = t.wrapT = wrap;
  return out;
}
const skin = () => charWood(512, true);
const bark = () => charWood(256, false);

// ── 빛 번짐(가짜 볼류메트릭)·바닥 그림자용 원형 그라데이션
export function radial(inner, outer, size = 128) {
  const [c, g] = cv(size), h = size / 2;
  const gr = g.createRadialGradient(h, h, 0, h, h, h);
  gr.addColorStop(0, inner); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// ── 창밖 밤거리: 구름에 번진 달빛, 층층이 겹친 건물 그림자, 드문드문 켜진 창
function nightView() {
  const W = 512, H = 384, [c, g] = cv(W, H), sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0d1826'); sky.addColorStop(0.65, '#22323f'); sky.addColorStop(1, '#2b2f2c'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
  const m = g.createRadialGradient(330, 70, 4, 330, 70, 190); m.addColorStop(0, 'rgba(214,228,240,0.95)'); m.addColorStop(0.06, 'rgba(170,196,220,0.55)'); m.addColorStop(0.3, 'rgba(110,140,170,0.2)'); m.addColorStop(1, 'rgba(90,120,150,0)'); g.fillStyle = m; g.fillRect(0, 0, W, H);
  stains(g, W, H, 16, '12,18,26', 0.35, 40, 130);   // 구름
  ['#1a242c', '#111920', '#080d11'].forEach((col, k) => {
    for (let x = -10; x < W;) { const w = R(34, 90), h = R(70, 150) + (2 - k) * 34, y = H - h; g.fillStyle = col; g.fillRect(x, y, w, h); if (rnd() < 0.4) g.fillRect(x + w * 0.4, y - R(10, 26), 3, 26);
      for (let wy = y + 9; wy < H - 6; wy += 13) for (let wx = x + 6; wx < x + w - 8; wx += 11) if (rnd() < 0.05 + k * 0.015) { g.fillStyle = rnd() < 0.8 ? 'rgba(226,176,96,0.75)' : 'rgba(150,200,210,0.6)'; g.fillRect(wx, wy, 5, 6); }
      x += w + R(-6, 10); }
  });
  const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}

export function makeTextures() {
  seed = 1337; // 매번 같은 모습
  return { wallpaper: wallpaper(), wainscot: wainscot(), parquet: parquet(), ceiling: ceiling(), tiles: tiles(),
    concrete: wetConcrete(), metal: metal(), door: door(), skin: skin(), bark: bark(), night: nightView() };
}
