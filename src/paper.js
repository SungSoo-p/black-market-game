// 블랙마켓 조간: 밤이 끝나면 그 밤이 신문 1면 한 장이 된다. 화면에 보이는 것과 남에게 보내는 것이 같은 그림이다.
//   story: 그 밤에 맞는 기사를 고른다(글은 config.js PAPER). DOM 없는 함수라 node로 검사한다
//   develop · print: 사진을 망점으로 바꾸고 Canvas 2D로 찍는다. 명조 글꼴은 기기마다 다르므로 모든 글을 재어 보고 크기와 줄을 맞춘다
import { CFG, STOCKS, PAPER, FX } from './config.js';
import { causeOf } from './events.js';
import { totalAssets } from './market.js';

export const W = 1080, H = 1350;   // 인스타그램·카카오톡에서 잘리지 않는 4:5
const fe = (n) => Math.round(n).toLocaleString('ko-KR');
export const won = (n, round = Math.floor) => (n < 1e5 ? fe(n) + '원' : fe(round(n / 1e4)) + '만 원');   // 10만 원이 안 되면 원까지 적는다
export const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]);
const minutes = (t) => Math.floor((t * 360) / CFG.GAME_SECONDS + 1e-6);
const spoken = (t) => { const m = minutes(t); return `새벽 ${Math.floor(m / 60)}시${m % 60 ? ` ${m % 60}분` : ''}`; };   // 새벽 3시 12분

// s: 끝난 밤의 상태 · no: 몇 번째 밤인가 · now: 실제 날짜
export function story(s, no = 1, now = new Date()) {
  const k = s.phone.repaid ? 'REPAID' : s.ending, P = PAPER[k], by = causeOf(s), r = s.rec || {}, cash = s.market.cash, all = totalAssets(s.market), left = 360 - minutes(s.elapsedTime);
  const side = s.mon.side || (no % 2 ? 'L' : 'R'), gap = CFG.GOAL_CASH - (k === 'BAD' ? all : cash) + (k === 'REPAID' ? CFG.PHONE.KIND : 0);   // 06:00에는 현금만 치지만, 죽은 밤은 그때 가진 것을 다 친다
  const v = { at: spoken(s.elapsedTime), left, gap: won(gap, Math.ceil), cash: won(cash), day: now.getDate() + '일', door: r.door || 0, side: side === 'L' ? '왼쪽' : '오른쪽', n: s.stage || 1 }, f = (t) => fill(t, v);
  const sub = k === 'BAD' ? [by === 'doomed' ? P.money.doomed : gap > 0 ? P.money.gap : P.money.over, P.cause[by]] : [P.sub[0], P.calm && !v.door ? P.calm : P.unsold && all >= CFG.GOAL_CASH ? P.unsold : P.sub[1]];
  const dead = s.phone.camOff === side && k !== 'GOOD';   // 전화 한 통에 꺼진 카메라는 아무것도 찍지 못했다
  return {
    no, date: `${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일 ${'일월화수목금토'[now.getDay()]}요일`, night: f(PAPER.night), head: (k === 'BAD' && left <= P.LAST ? P.last : P.head).map(f), sub: sub.map(f),
    lead: P.lead.filter((t) => v.door || !t.includes('{door}')).map(f), stamp: P.stamp, ad: P.ad, cap: dead ? PAPER.dead : f(P.photo),
    photo: dead ? null : { side, ...{ BAD: { pos: 3, zoom: 1 }, REPAID: { pos: 3, zoom: 1 }, CLEAR: { pos: 2, zoom: 1.6 }, NORMAL: { pos: 1, zoom: 2 }, GOOD: { pos: 0, zoom: 1 } }[k] },   // 3 문 앞에서 올려다보는 얼굴 · 1 복도 끝에 선 새 근무자 · 0 빈 복도
    line: [...(r.line || []), Math.round((k === 'BAD' ? all : cash) / 1e4)], end: s.elapsedTime, lost: k === 'BAD',
    table: STOCKS.map((x) => { const p = s.market.prices[x.sym], on = s.market.listed[x.sym]; return [x.sym, on ? fe(p) : PAPER.none, on ? (p / x.base - 1) * 100 : null]; }),
  };
}

// ── 찍기
const MYEONGJO = "'Noto Serif KR','Noto Serif CJK KR','Nanum Myeongjo','NanumMyeongjo','AppleMyungjo','Batang','바탕',serif", GOTHIC = "'Apple SD Gothic Neo','Noto Sans KR','Malgun Gothic',sans-serif";
const INK = '#1d1a16', PALE = '#ddd6c4', RED = '#a3221b', PW = 592, PH = 392;   // PW·PH: 사진의 크기
const paperCv = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

// 굵은 명조가 없는 기기에서는 제목이 가늘게 나온다. 글자 하나를 찍어 먹이 묻은 넓이를 재고, 모자란 만큼 테두리를 덧그릴 굵기를 돌려준다(굵은 명조가 있으면 거의 0)
function thin(fam) {
  const g = paperCv(100, 100).getContext('2d', { willReadFrequently: true }); g.font = `900 90px ${fam}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('종', 50, 52);
  const d = g.getImageData(0, 0, 100, 100).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i]; return Math.min(5, Math.max(0, (0.34 - n / 255 / 1e4) * 30));
}
// 망점 사진: 밝기를 고르게 펴고 45도로 누운 점의 크기로 바꾼다. zoom: 가운데서 조금 위를 그만큼 당겨 싣는다(복도 멀리 선 것은 그 자리에 찍힌다)
export function develop(src, zoom, dot = 4.4) {
  const w = PW, h = PH, c = paperCv(w, h), g = c.getContext('2d', { willReadFrequently: true }), k = Math.max(w / src.width, h / src.height) * zoom, dw = src.width * k, dh = src.height * k;
  g.drawImage(src, (w - dw) / 2, Math.min(0, Math.max(h - dh, h * 0.5 - dh * 0.45)), dw, dh);
  const im = g.getImageData(0, 0, w, h), d = im.data, n = w * h, L = new Float32Array(n), hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) { const v = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11; L[i] = v; hist[v | 0]++; }
  const at = (q) => { let sum = 0; for (let i = 0; i < 256; i++) if ((sum += hist[i]) >= n * q) return i; return 255; }, lo = at(0.03), hi = Math.max(lo + 8, at(0.995));
  if (hi < 20) return null;   // 아무것도 찍히지 않았다
  const q = Math.PI / dot;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, lum = Math.min(1, Math.max(0, (L[i] - lo) / (hi - lo))) ** 0.72 * 1.12 - 0.04, scr = 0.5 + 0.25 * (Math.cos((x + y) * q) + Math.cos((x - y) * q));
    d[i * 4] = 29; d[i * 4 + 1] = 26; d[i * 4 + 2] = 22; d[i * 4 + 3] = 255 * Math.min(1, Math.max(0, (scr - lum) * 2.6 + 0.5));
  }
  g.putImageData(im, 0, 0); return c;
}

// 한 번에 다 찍으면 느린 휴대폰의 첫 신문에서 화면이 1초쯤 멈춘다(글꼴을 처음 읽는다). 세 번에 나눠 찍는다: 부른 쪽이 한 프레임에 하나씩 이어 간다
export function* print(st, half, site = '') {
  const c = paperCv(W, H), g = c.getContext('2d'), X = 56, R = W - X, CW = R - X;
  const font = (weight, size, fam) => { g.font = `${weight} ${size}px ${fam}`; };
  const fit = (s, size, weight, fam, max) => { font(weight, size, fam); const w = g.measureText(s).width; return w > max ? Math.floor((size * max) / w) : size; };
  const text = (s, x, y, size, { weight = 400, fam = MYEONGJO, align = 'left', max = CW, color = INK, bold = 0 } = {}) => {   // 폭을 넘으면 글자를 줄인다
    font(weight, fit(s, size, weight, fam, max), fam);
    g.textAlign = align; g.fillStyle = color; g.fillText(s, x, y); if (bold) { g.strokeStyle = color; g.lineWidth = bold; g.lineJoin = 'round'; g.strokeText(s, x, y); }
  };
  const rule = (y, h, x0 = X, x1 = R) => { g.fillStyle = INK; g.fillRect(x0, y, x1 - x0, h); };

  // 종이: 누렇게 바랜 색, 가장자리의 때, 짧은 섬유(가운데 접힌 자국은 맨 나중에 덮는다)
  g.fillStyle = PALE; g.fillRect(0, 0, W, H);
  const edge = g.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.86); edge.addColorStop(0, 'rgba(90,66,30,0)'); edge.addColorStop(1, 'rgba(90,66,30,.42)'); g.fillStyle = edge; g.fillRect(0, 0, W, H);
  g.lineWidth = 1; for (let i = 0; i < 900; i++) { const x = Math.random() * W, y = Math.random() * H, a = Math.random() * 6; g.strokeStyle = i % 3 ? 'rgba(80,60,30,.12)' : 'rgba(255,252,240,.35)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 7, y + Math.sin(a) * 7); g.stroke(); }

  // 머리: 호수 · 날짜 · 값, 제호, 두 줄 괘선
  g.textBaseline = 'alphabetic'; const fat = thin(MYEONGJO);
  text(`제${st.no}호`, X, 62, 25, { weight: 600 }); text(st.date, W / 2, 62, 25, { weight: 600, align: 'center' }); text(PAPER.price, R, 62, 25, { weight: 600, align: 'right' });
  rule(78, 2); text(PAPER.name, W / 2, 183, 110, { weight: 900, align: 'center', bold: 1 + fat }); rule(210, 7); rule(222, 2);

  // 제목 두 줄과 작은 제목
  const big = Math.min(...st.head.map((s) => fit(s, 122, 900, MYEONGJO, CW))); let y = 232; for (const s of st.head) { y += big * 1.05; text(s, X - 4, y - big * 0.11, big, { weight: 900, bold: 2 + fat, max: CW + 8 }); }
  yield;
  y += 24; rule(y, 2); const mark = y + 56; y += 50; for (const s of st.sub) { text(s, X, y, 42, { weight: 700, fam: GOTHIC, max: CW - 312 }); y += 55; } y -= 24;   // 오른쪽 312는 도장 자리

  // 사진(왼쪽)과 밤사이 잔고 · 마감 시세(오른쪽)
  const RX = X + PW + 30, top = y;
  if (half) g.drawImage(half, X, top);
  else { g.fillStyle = INK; g.fillRect(X, top, PW, PH); for (let i = 0; i < 5200; i++) { g.fillStyle = `rgba(221,214,196,${Math.random() * 0.5})`; g.fillRect(X + Math.random() * (PW - 9), top + Math.random() * (PH - 2), 2 + Math.random() * 7, 2); } g.fillStyle = INK; g.fillRect(X + PW / 2 - 120, top + PH / 2 - 38, 240, 72); text(PAPER.noPhoto, X + PW / 2, top + PH / 2 + 14, 40, { weight: 700, fam: GOTHIC, align: 'center', color: PALE }); }
  g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(X + 1.5, top + 1.5, PW - 3, PH - 3); text(st.cap, X, top + PH + 32, 24, { fam: GOTHIC, max: PW });
  { // 잔고: 시작부터 끝난 때까지. 목표는 점선, 끊긴 자리는 가위표
    const w = R - RX, h = 184, x0 = RX, y0 = top + 40, goal = CFG.GOAL_CASH / 1e4, all = st.line, hi = Math.max(goal * 1.28, ...all) * 1.02, px = (i) => x0 + Math.min(1, (i * FX.LINE_SEC) / CFG.GAME_SECONDS) * w, py = (v) => y0 + h - 4 - (v / hi) * (h - 8);
    text(PAPER.chart, x0, top + 26, 27, { weight: 700, fam: GOTHIC }); rule(y0, 2, x0, R); rule(y0 + h, 2, x0, R);
    g.strokeStyle = INK; g.lineWidth = 2; g.setLineDash([9, 7]); g.beginPath(); g.moveTo(x0, py(goal)); g.lineTo(R, py(goal)); g.stroke(); g.setLineDash([]); text(PAPER.goal, x0, py(goal) - 8, 21, { fam: GOTHIC, weight: 700 });
    const ex = x0 + (st.end / CFG.GAME_SECONDS) * w, pts = all.map((v, i) => [i < all.length - 1 ? Math.min(ex, px(i)) : ex, py(v)]), ey = pts[pts.length - 1][1];
    g.fillStyle = 'rgba(29,26,22,.16)'; g.beginPath(); g.moveTo(pts[0][0], y0 + h); for (const p of pts) g.lineTo(...p); g.lineTo(ex, y0 + h); g.fill();
    g.strokeStyle = INK; g.lineWidth = 5; g.lineJoin = 'round'; g.beginPath(); for (const p of pts) g.lineTo(...p); g.stroke();
    if (st.lost) { g.strokeStyle = RED; g.lineWidth = 7; g.beginPath(); const q = 13, cx = Math.min(R - q, ex); g.moveTo(cx - q, ey - q); g.lineTo(cx + q, ey + q); g.moveTo(cx + q, ey - q); g.lineTo(cx - q, ey + q); g.stroke(); } else { g.fillStyle = INK; g.beginPath(); g.arc(ex - 7, ey, 9, 0, 7); g.fill(); }
    const ty = y0 + h + 42; text(PAPER.table, x0, ty, 27, { weight: 700, fam: GOTHIC }); rule(ty + 13, 2, x0, R);
    st.table.forEach(([sym, p, up], i) => { const yy = ty + 45 + i * 33; text(sym, x0, yy, 24, { fam: GOTHIC, weight: 700 }); text(p, x0 + w * 0.66, yy, 24, { fam: GOTHIC, align: 'right' }); if (up !== null) text(Math.abs(up) < 0.5 ? '0%' : `${up > 0 ? '▲' : '▼'}${Math.abs(up).toFixed(0)}%`, R, yy, 24, { fam: GOTHIC, align: 'right', weight: 700 }); });
  }
  yield;
  // 기사와 구인. 남는 자리에 맞춰 글자를 줄이고, 마지막 줄에 한 낱말만 남지 않게 한다. 낱말의 폭은 한 번만 잰다(크기마다 다시 재면 느리다)
  y = top + PH + 54; const bottom = H - 118; rule(y, 2); font(600, 36, MYEONGJO);
  const words = st.lead.join(' ').split(' ').map((w) => [w, g.measureText(w).width / 36]), blank = g.measureText(' ').width / 36;
  const wrap = (size) => { const out = []; for (const [w, len] of words) { const l = out[out.length - 1]; if (l && (l[1] + blank + len) * size <= CW) { l[0] += ' ' + w; l[1] += blank + len; } else out.push([w, len]); } return out; };
  let size = 37, lines; do lines = wrap(--size); while (size > 22 && (lines.length * size * 1.42 > bottom - y - 14 || (lines.length > 1 && lines[lines.length - 1][1] * size < CW * 0.2)));
  const lh = (bottom - y - 6) / lines.length; lines.forEach(([s], i) => text(s, X, y + 4 + (i + 0.5) * Math.min(lh, size * 1.55) + size * 0.36, size, { weight: 600 }));
  g.fillStyle = INK; g.fillRect(X, H - 110, CW, 50); g.fillStyle = PALE; g.fillRect(X + 6, H - 104, 84, 38); text(PAPER.adName, X + 48, H - 75, 27, { weight: 800, fam: GOTHIC, align: 'center' }); text(st.ad, X + 108, H - 75, 27, { weight: 700, fam: GOTHIC, color: PALE, max: CW - 124 });
  text('BLACK MARKET: 괴물의 비밀', X, H - 24, 24, { weight: 700, fam: GOTHIC }); text(site || st.night, R, H - 24, 24, { weight: 700, fam: GOTHIC, align: 'right' });
  const fold = g.createLinearGradient(0, H / 2 - 60, 0, H / 2 + 60); fold.addColorStop(0, 'rgba(60,50,30,0)'); fold.addColorStop(0.49, 'rgba(60,50,30,.1)'); fold.addColorStop(0.51, 'rgba(255,250,235,.28)'); fold.addColorStop(1, 'rgba(255,250,235,0)'); g.fillStyle = fold; g.fillRect(0, H / 2 - 60, W, 120);

  // 붉은 도장: 작은 제목 옆 빈자리에 비스듬히, 잉크가 고르지 않게
  const s = paperCv(330, 150), q = s.getContext('2d'); q.strokeStyle = q.fillStyle = RED; q.lineWidth = 8; q.strokeRect(10, 10, 310, 130); q.lineWidth = 3; q.strokeRect(22, 22, 286, 106); q.font = `900 66px ${MYEONGJO}`; q.textAlign = 'center'; q.textBaseline = 'middle'; const w = q.measureText(st.stamp).width; if (w > 262) q.font = `900 ${Math.floor((66 * 262) / w)}px ${MYEONGJO}`; q.fillText(st.stamp, 165, 80); if (fat > 1) { q.lineWidth = fat * 0.5; q.strokeText(st.stamp, 165, 80); }
  q.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 260; i++) { q.globalAlpha = Math.random() * 0.75; q.beginPath(); q.arc(Math.random() * 330, Math.random() * 150, Math.random() * 3.4, 0, 7); q.fill(); }
  g.save(); g.translate(R - 150, mark); g.rotate(-0.13); g.globalAlpha = 0.92; g.globalCompositeOperation = 'multiply'; g.drawImage(s, -152, -69, 304, 138); g.restore();
  return c;
}
