// Canvas 2D 캔들스틱 + 거래량. 최근 100개만 그린다.
import { uiZ } from './mobile.js';
const UP = '#00E676', DOWN = '#FF4040', SP = '#A855F7', GRID = '#1f5238', DIM = '#7d9f8a', WARN = '#FFB000', NUM = '11px Dot, ui-monospace, Consolas, "Malgun Gothic", monospace';

const SIDE_COL = { buy: '#1fd673', sell: '#ff5a5a', short: '#c08cff', cover: '#7fc8ff' };
const SIDE_TXT = { buy: '매수', sell: '매도', short: '공매도', cover: '환매' };
const fmt = (v) => Math.round(v).toLocaleString('ko-KR');

// ov(선택): { avg, posSide:'long'|'short', liq, orders:[{side,limit,qty}], fills:[{side,price,seq}], seq, hoverY }
// 그린 뒤 canvas._map 에 y↔가격 변환 정보를 남긴다 (차트 클릭 주문용).
export function drawChart(canvas, candles, cur, special, ov = {}) {
  const N = canvas.clientWidth < 480 ? 60 : 100;   // 휴대폰 폭에서는 캔들이 뭉개지지 않게 60개만
  const dpr = Math.min((window.devicePixelRatio || 1) * uiZ, 2);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);

  const list = (cur && cur.n > 0 ? candles.concat([cur]) : candles.slice()).slice(-N);
  const AXIS = 64, TOP = 10, volH = Math.round(h * 0.2), plotH = h - TOP - volH - 12, plotW = w - AXIS;
  if (!list.length) { g.fillStyle = DIM; g.font = '13px system-ui'; g.fillText('상장 대기 중…', 20, 30); return; }

  let hi = -Infinity, lo = Infinity, vmax = 1;
  for (const c of list) { hi = Math.max(hi, c.h); lo = Math.min(lo, c.l); vmax = Math.max(vmax, c.v); }
  for (const v of [ov.avg, ...(ov.orders || []).map((o) => o.limit)]) if (v) { hi = Math.max(hi, v); lo = Math.min(lo, v); } // 평단·지정가는 항상 보이게
  if (hi === lo) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * 0.08; hi += pad; lo -= pad;
  const y = (v) => TOP + ((hi - v) / (hi - lo)) * plotH;

  g.font = NUM; g.textBaseline = 'middle';
  for (let i = 0; i <= 4; i++) {
    const v = lo + ((hi - lo) * i) / 4, yy = y(v);
    g.setLineDash([2, 4]); g.strokeStyle = GRID; g.lineWidth = 1; g.beginPath(); g.moveTo(0, yy + 0.5); g.lineTo(plotW, yy + 0.5); g.stroke(); g.setLineDash([]);
    g.fillStyle = DIM; g.fillText(Math.round(v).toLocaleString('ko-KR'), plotW + 6, yy);
  }

  const slot = plotW / N, bw = Math.max(2, slot * 0.68), x0 = plotW - list.length * slot;
  list.forEach((c, i) => {
    const x = x0 + i * slot + slot / 2, up = c.c >= c.o;
    const col = special && up ? SP : up ? UP : DOWN;
    g.strokeStyle = g.fillStyle = col;
    g.beginPath(); g.moveTo(x, y(c.h)); g.lineTo(x, y(c.l)); g.stroke();
    const by = y(Math.max(c.o, c.c)), bh = Math.max(1, Math.abs(y(c.o) - y(c.c))), vh = (c.v / vmax) * volH, sm = slot * 0.3;
    for (const [k, a] of [[0, 0.42], [1, 0.2]]) { g.globalAlpha = a; g.fillRect(x + bw / 2 + k * sm, by, sm, bh); g.globalAlpha = a * 0.55; g.fillRect(x + bw / 2 + k * sm, h - 2 - vh, sm, vh); }   // 비디오처럼 색이 오른쪽으로 번진다. 다음 캔들이 위에 덮인다
    g.globalAlpha = 1; g.fillRect(x - bw / 2, by, bw, bh);
    g.globalAlpha = 0.55; g.fillRect(x - bw / 2, h - 2 - vh, bw, vh); g.globalAlpha = 1;
  });

  // 체결 표식: 매수·환매 ▲(가격 아래), 매도·공매도 ▼(가격 위)
  const first = (ov.seq || 0) + (cur && cur.n > 0 ? 1 : 0) - list.length;
  g.font = 'bold 10px system-ui'; g.textAlign = 'center';
  for (const f of ov.fills || []) {
    const i = f.seq - first; if (i < 0 || i >= list.length) continue;
    const x = x0 + i * slot + slot / 2, yy = y(f.price), upT = f.side === 'buy' || f.side === 'cover', col = SIDE_COL[f.side];
    g.fillStyle = col; g.strokeStyle = '#000'; g.lineWidth = 1;
    g.beginPath();
    if (upT) { g.moveTo(x, yy + 3); g.lineTo(x - 6, yy + 13); g.lineTo(x + 6, yy + 13); } else { g.moveTo(x, yy - 3); g.lineTo(x - 6, yy - 13); g.lineTo(x + 6, yy - 13); }
    g.closePath(); g.fill(); g.stroke();
    g.fillText(SIDE_TXT[f.side], x, upT ? yy + 21 : yy - 20);
  }
  // 제보·뉴스 표식: 그 캔들에 옅은 세로 점선과 맨 위 작은 글자 (제보 = 노랑, 뉴스 = 오른 쪽/내린 쪽 색)
  g.font = 'bold 10px system-ui';
  let lastX = -1e9, row = 0;   // 가까운 표식은 글자가 겹치지 않게 두 줄로 번갈아 놓는다
  for (const mk of [...(ov.marks || [])].sort((p, q) => p.seq - q.seq)) {
    const i = mk.seq - first; if (i < 0 || i >= list.length) continue;
    const x = x0 + i * slot + slot / 2, col = mk.k === 'hint' ? '#FFB000' : mk.up ? UP : DOWN;
    row = x - lastX < 34 ? 1 - row : 0; lastX = x;
    g.globalAlpha = 0.35; g.setLineDash([2, 4]); g.strokeStyle = col; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x + 0.5, TOP + 14 + row * 12); g.lineTo(x + 0.5, TOP + plotH); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    g.fillStyle = col; g.fillText((mk.k === 'hint' ? '제보' : '뉴스') + (mk.up ? '↑' : '↓'), Math.min(x, plotW - 16), TOP + 9 + row * 12);
  }
  g.textAlign = 'left';

  // 가로선 + 오른쪽 축 라벨. 범위를 벗어나면 가장자리에 화살표로 붙인다.
  const hline = (v, col, label, dash) => {
    let yy = y(v), arrow = '';
    if (yy < TOP) { yy = TOP; arrow = ' ↑'; } else if (yy > TOP + plotH) { yy = TOP + plotH; arrow = ' ↓'; }
    g.setLineDash(dash); g.strokeStyle = col; g.lineWidth = 1; g.beginPath(); g.moveTo(0, yy + 0.5); g.lineTo(plotW, yy + 0.5); g.stroke(); g.setLineDash([]);
    g.font = 'bold 11px Dot, system-ui'; const tw = g.measureText(label + arrow).width;
    g.fillStyle = 'rgba(0,0,0,.75)'; g.fillRect(6, yy - 9, tw + 8, 17);
    g.fillStyle = col; g.fillText(label + arrow, 10, yy);
    g.font = NUM;
  };
  for (const o of ov.orders || []) hline(o.limit, SIDE_COL[o.side], `지정 ${SIDE_TXT[o.side]} ${fmt(o.qty)}주 @ ${fmt(o.limit)}`, [2, 3]);
  if (ov.avg) hline(ov.avg, ov.posSide === 'short' ? '#c08cff' : '#4fd1ff', `${ov.posSide === 'short' ? '숏 진입가' : '롱 평균가'} ${fmt(ov.avg)}`, []);
  if (ov.liq) hline(ov.liq, '#ff3030', `청산가 ${fmt(ov.liq)}`, [8, 4]);

  const last = list[list.length - 1].c, yl = y(last);
  g.setLineDash([4, 4]); g.strokeStyle = WARN; g.beginPath(); g.moveTo(0, yl + 0.5); g.lineTo(plotW, yl + 0.5); g.stroke(); g.setLineDash([]);
  g.fillStyle = WARN; g.fillRect(plotW + 1, yl - 9, AXIS - 2, 18);
  g.font = NUM; g.fillStyle = '#080C10'; g.fillText(last.toLocaleString('ko-KR'), plotW + 5, yl);

  // 마우스 십자선: 그 높이의 가격 표시 (클릭하면 그 가격으로 주문 메뉴)
  const toPrice = (yy) => Math.max(1, Math.round(hi - ((yy - TOP) / plotH) * (hi - lo)));
  if (ov.hoverY != null && ov.hoverY >= TOP && ov.hoverY <= TOP + plotH) {
    const hy = ov.hoverY, hp = toPrice(hy);
    g.setLineDash([3, 3]); g.strokeStyle = 'rgba(220,230,235,.6)'; g.beginPath(); g.moveTo(0, hy + 0.5); g.lineTo(plotW, hy + 0.5); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#dfe7ec'; g.fillRect(plotW + 1, hy - 9, AXIS - 2, 18);
    g.fillStyle = '#050708'; g.fillText(fmt(hp), plotW + 5, hy);
    g.font = '11px system-ui'; g.fillStyle = 'rgba(220,230,235,.75)';
    const tip = `${ov.touch ? '' : '클릭: '}${fmt(hp)}원에 ${hp < last ? '매수·환매' : hp > last ? '매도·공매도' : '주문'} 지정가`;
    g.fillText(tip, Math.max(6, plotW - g.measureText(tip).width - 8), hy - 10);
  }
  canvas._map = { top: TOP, plotH, plotW, toPrice, last };
}
