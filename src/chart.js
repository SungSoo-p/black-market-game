// Canvas 2D 캔들스틱 + 거래량. 최근 100개만 그린다.
const UP = '#00E676', DOWN = '#FF4040', SP = '#A855F7', GRID = '#1b2631', DIM = '#6f8294', WARN = '#FFB000';

export function drawChart(canvas, candles, cur, special) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);

  const list = (cur && cur.n > 0 ? candles.concat([cur]) : candles.slice()).slice(-100);
  const AXIS = 64, TOP = 10, volH = Math.round(h * 0.2), plotH = h - TOP - volH - 12, plotW = w - AXIS;
  if (!list.length) { g.fillStyle = DIM; g.font = '13px system-ui'; g.fillText('상장 대기 중…', 20, 30); return; }

  let hi = -Infinity, lo = Infinity, vmax = 1;
  for (const c of list) { hi = Math.max(hi, c.h); lo = Math.min(lo, c.l); vmax = Math.max(vmax, c.v); }
  if (hi === lo) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * 0.08; hi += pad; lo -= pad;
  const y = (v) => TOP + ((hi - v) / (hi - lo)) * plotH;

  g.font = '11px ui-monospace, Consolas, monospace'; g.textBaseline = 'middle';
  for (let i = 0; i <= 4; i++) {
    const v = lo + ((hi - lo) * i) / 4, yy = y(v);
    g.strokeStyle = GRID; g.lineWidth = 1; g.beginPath(); g.moveTo(0, yy + 0.5); g.lineTo(plotW, yy + 0.5); g.stroke();
    g.fillStyle = DIM; g.fillText(Math.round(v).toLocaleString('ko-KR'), plotW + 6, yy);
  }

  const slot = plotW / 100, bw = Math.max(2, slot * 0.68), x0 = plotW - list.length * slot;
  list.forEach((c, i) => {
    const x = x0 + i * slot + slot / 2, up = c.c >= c.o;
    const col = special && up ? SP : up ? UP : DOWN;
    g.strokeStyle = g.fillStyle = col;
    g.beginPath(); g.moveTo(x, y(c.h)); g.lineTo(x, y(c.l)); g.stroke();
    g.fillRect(x - bw / 2, y(Math.max(c.o, c.c)), bw, Math.max(1, Math.abs(y(c.o) - y(c.c))));
    const vh = (c.v / vmax) * volH;
    g.globalAlpha = 0.55; g.fillRect(x - bw / 2, h - 2 - vh, bw, vh); g.globalAlpha = 1;
  });

  const last = list[list.length - 1].c, yl = y(last);
  g.setLineDash([4, 4]); g.strokeStyle = WARN; g.beginPath(); g.moveTo(0, yl + 0.5); g.lineTo(plotW, yl + 0.5); g.stroke(); g.setLineDash([]);
  g.fillStyle = WARN; g.fillRect(plotW + 1, yl - 9, AXIS - 2, 18);
  g.fillStyle = '#080C10'; g.fillText(last.toLocaleString('ko-KR'), plotW + 5, yl);
}
