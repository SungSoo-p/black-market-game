import { CFG, STOCKS } from './config.js';

const newCandle = (p) => ({ o: p, h: p, l: p, c: p, v: 0, n: 0 });
// 난수 3개를 더해 종 모양에 가까운 변동폭을 만든다 (-3 ~ 3)
const noise = (rnd) => (rnd() + rnd() + rnd() - 1.5) * 2;

export function createMarket(rnd = Math.random) {
  const m = { prices: {}, ref: {}, listed: {}, candles: {}, cur: {}, drifts: [], holdings: {}, cash: CFG.START_CASH, tickN: 0,
    seq: {}, orders: [], fills: [], nextId: 1, fees: 0 }; // seq: 종목별 완성 캔들 누적 번호(차트 표식용) · orders: 대기 중 지정가 · fills: 체결 내역
  for (const s of STOCKS) {
    m.holdings[s.sym] = { qty: 0, cost: 0, sq: 0, sm: 0, sl: 0, debt: 0 }; // qty/cost: 롱(debt: 레버리지 차입금) · sq: 숏 수량 · sm: 숏 진입 금액 · sl: 묶인 증거금
    m.listed[s.sym] = !s.special;
    m.candles[s.sym] = [];
    let p = s.base;
    if (!s.special) {
      // 시작 전 과거 캔들 40개
      for (let i = 0; i < 40; i++) {
        const c = newCandle(p);
        for (let k = 0; k < CFG.CANDLE_TICKS; k++) {
          p = Math.max(1, Math.round(p * (1 + s.vol * noise(rnd))));
          c.h = Math.max(c.h, p); c.l = Math.min(c.l, p); c.c = p; c.v += Math.round(20 + rnd() * 40);
        }
        m.candles[s.sym].push(c);
      }
    }
    m.seq[s.sym] = m.candles[s.sym].length;
    m.prices[s.sym] = p;
    m.ref[s.sym] = p;
    m.cur[s.sym] = newCandle(p);
  }
  return m;
}

export function listStock(m, sym) {
  const s = STOCKS.find((x) => x.sym === sym);
  m.listed[sym] = true; m.prices[sym] = s.base; m.ref[sym] = s.base;
  m.candles[sym] = []; m.cur[sym] = newCandle(s.base);
}

// ticks 동안 총 pct 만큼 이동하는 충격
export function addShock(m, sym, pct, ticks) {
  m.drifts.push({ sym, per: Math.pow(Math.max(0.01, 1 + pct), 1 / ticks) - 1, left: ticks });
}

export function tickPrices(m, rnd = Math.random) {
  for (const s of STOCKS) {
    if (!m.listed[s.sym]) continue;
    let r = s.vol * noise(rnd);
    for (const d of m.drifts) if (d.sym === s.sym && d.left > 0) r += d.per;
    const p = Math.max(1, Math.round(m.prices[s.sym] * (1 + r)));
    m.prices[s.sym] = p;
    const c = m.cur[s.sym];
    c.h = Math.max(c.h, p); c.l = Math.min(c.l, p); c.c = p;
    c.v += Math.round(15 + rnd() * 30 + Math.abs(r) * 3000); c.n++;
    if (c.n >= CFG.CANDLE_TICKS) {
      const list = m.candles[s.sym];
      list.push(c); m.seq[s.sym] = (m.seq[s.sym] || 0) + 1;
      if (list.length > CFG.MAX_CANDLES) list.shift();
      m.cur[s.sym] = newCandle(p);
    }
  }
  accrueInterest(m);
  for (const d of m.drifts) d.left--;
  m.drifts = m.drifts.filter((d) => d.left > 0);
  m.tickN++;
}

// 레버리지 이자: 롱은 차입금이 늘고, 숏은 (차입분 = 진입금액 - 증거금/SHORT_MARGIN)만큼 증거금이 깎인다. 배율 1x 숏은 차입분 0.
export function accrueInterest(m) {
  for (const s of STOCKS) {
    const h = m.holdings[s.sym];
    if (h.qty > 0 && h.debt > 0) h.debt += Math.round(h.debt * CFG.LEV_INTEREST);
    if (h.sq > 0) { const borrowed = h.sm - h.sl / CFG.SHORT_MARGIN; if (borrowed > 0) h.sl = Math.max(0, h.sl - Math.round(borrowed * CFG.LEV_INTEREST)); }
  }
}
const fail = (msg) => ({ ok: false, msg });
export const feeOf = (total) => Math.round(total * CFG.FEE_RATE);
// 체결 기록: 차트 표식(▲▼)과 체결 내역에 쓴다. how: 'market' | 'limit'
function record(m, sym, side, r, how) {
  if (!m.fills) m.fills = [];
  m.fills.push({ sym, side, qty: r.qty, price: r.price, fee: r.fee, how, t: m.tickN, seq: (m.seq && m.seq[sym]) || 0 });
  if (m.fills.length > 80) m.fills.shift();
  if (r.pnl != null) { m.closed = (m.closed || 0) + 1; if (r.pnl > 0) m.wins = (m.wins || 0) + 1; } // 엔딩 카드의 '청산한 거래' 집계
  m.fees = (m.fees || 0) + r.fee;
  return r;
}

export const maxLevOf = (sym) => Math.min(CFG.MAX_LEV, STOCKS.find((x) => x.sym === sym)?.maxLev || 1);
const levOf = (lev, sym) => Math.min(sym ? maxLevOf(sym) : CFG.MAX_LEV, Math.max(1, Math.floor(Number(lev)) || 1));

// 레버리지 롱: 진입 금액/배율만 현금으로 내고 나머지는 차입(debt). 청산 시 차입금을 먼저 갚는다.
export function buy(m, sym, qty, lev = 1, how = 'market') {
  qty = Math.floor(Number(qty));
  if (!Number.isFinite(qty) || qty <= 0) return fail('수량을 1 이상 정수로 입력하세요.');
  if (!m.listed[sym]) return fail('아직 상장되지 않은 종목입니다.');
  if (Math.floor(Number(lev)) > maxLevOf(sym)) return fail(`${sym}은(는) 최대 ${maxLevOf(sym)}배까지 가능합니다.`);
  lev = levOf(lev, sym);
  const price = m.prices[sym], total = qty * price, own = Math.ceil(total / lev), fee = feeOf(total);
  if (own + fee > m.cash) return fail(`현금이 부족합니다. (수수료 ${fee.toLocaleString('ko-KR')}원 포함)`);
  const h = m.holdings[sym];
  if (h.sq > 0) return fail('이 종목은 숏 포지션이 있습니다. 먼저 환매하세요.');
  m.cash -= own + fee; h.qty += qty; h.cost += total; h.debt += total - own;
  return record(m, sym, 'buy', { ok: true, qty, price, total: own + fee, fee, lev }, how);
}

export function sell(m, sym, qty, _lev, how = 'market') {
  qty = Math.floor(Number(qty));
  if (!Number.isFinite(qty) || qty <= 0) return fail('수량을 1 이상 정수로 입력하세요.');
  const h = m.holdings[sym];
  if (qty > h.qty) return fail('보유 수량이 부족합니다.');
  const price = m.prices[sym], total = qty * price, all = qty === h.qty;
  const debt = all ? h.debt : Math.round((h.debt * qty) / h.qty), fee = feeOf(total), ret = Math.max(0, total - debt - fee);
  const basis = all ? h.cost : Math.round((h.cost * qty) / h.qty);
  h.cost = all ? 0 : Math.round((h.cost * (h.qty - qty)) / h.qty);
  h.debt -= debt; h.qty -= qty; m.cash += ret;
  return record(m, sym, 'sell', { ok: true, qty, price, total: ret, fee, pnl: total - basis }, how);
}

// 숏(공매도): 진입 금액 × SHORT_MARGIN 만큼 현금을 증거금으로 묶는다(레버리지 없음, 오히려 여유분을 더 묶음).
// 환매 시 돌려받는 금액 = 증거금 + (진입가 - 현재가) × 수량. 손실은 증거금까지만(0 미만 없음).
const marginOf = (total, lev = 1, sym) => Math.round((total * CFG.SHORT_MARGIN) / levOf(lev, sym));
export function shortOpen(m, sym, qty, lev = 1, how = 'market') {
  qty = Math.floor(Number(qty));
  if (!Number.isFinite(qty) || qty <= 0) return fail('수량을 1 이상 정수로 입력하세요.');
  if (!m.listed[sym]) return fail('아직 상장되지 않은 종목입니다.');
  if (Math.floor(Number(lev)) > maxLevOf(sym)) return fail(`${sym}은(는) 최대 ${maxLevOf(sym)}배까지 가능합니다.`);
  const h = m.holdings[sym];
  if (h.qty > 0) return fail('이 종목은 롱 보유 중입니다. 먼저 매도하세요.');
  const price = m.prices[sym], total = qty * price, lock = marginOf(total, lev, sym), fee = feeOf(total);
  if (lock + fee > m.cash) return fail(`증거금(진입 금액의 ${Math.round((CFG.SHORT_MARGIN / levOf(lev, sym)) * 100)}%)과 수수료가 부족합니다.`);
  m.cash -= lock + fee; h.sq += qty; h.sm += total; h.sl += lock;
  return record(m, sym, 'short', { ok: true, qty, price, total: lock + fee, fee, lev: levOf(lev, sym) }, how);
}

export function shortCover(m, sym, qty, _lev, how = 'market') {
  qty = Math.floor(Number(qty));
  if (!Number.isFinite(qty) || qty <= 0) return fail('수량을 1 이상 정수로 입력하세요.');
  const h = m.holdings[sym];
  if (qty > h.sq) return fail('숏 수량이 부족합니다.');
  const price = m.prices[sym], total = qty * price, all = qty === h.sq;
  const entry = all ? h.sm : Math.round((h.sm * qty) / h.sq), lock = all ? h.sl : Math.round((h.sl * qty) / h.sq);
  const fee = feeOf(total), ret = Math.max(0, lock + entry - total - fee);
  h.sm -= entry; h.sl -= lock; h.sq -= qty; m.cash += ret;
  return record(m, sym, 'cover', { ok: true, qty, price, total: ret, fee, pnl: entry - total }, how);
}

// 롱 매도 + 숏 환매 전부. 회수한 현금 합계를 돌려준다.
export function sellAll(m) {
  let sum = 0;
  for (const s of STOCKS) {
    const h = m.holdings[s.sym];
    if (h.qty > 0) sum += sell(m, s.sym, h.qty).total;
    if (h.sq > 0) sum += shortCover(m, s.sym, h.sq).total;
  }
  return sum;
}

// 낼 수 있는 가장 많은 수량(price: 지정가 주문이면 그 지정가). 증거금과 수수료는 원 단위로 올리고 반올림해 빠지므로 나눗셈만으로는 드물게 1주가 넘친다: 낼 수 있을 때까지 줄인다
const fit = (m, per, need) => { let n = Math.max(0, Math.floor(m.cash / per)); while (n > 0 && need(n) > m.cash) n--; return n; };
export const maxBuy = (m, sym, lev = 1, price = m.prices[sym]) => { const l = levOf(lev, sym); return fit(m, price * (1 / l + CFG.FEE_RATE), (n) => Math.ceil((n * price) / l) + feeOf(n * price)); };
export const maxShort = (m, sym, lev = 1, price = m.prices[sym]) => { const l = levOf(lev, sym); return fit(m, price * (CFG.SHORT_MARGIN / l + CFG.FEE_RATE), (n) => marginOf(n * price, l, sym) + feeOf(n * price)); };
export const avgPrice = (m, sym) => { const h = m.holdings[sym]; return h.qty ? h.cost / h.qty : 0; };
export const avgShortPrice = (m, sym) => { const h = m.holdings[sym]; return h.sq ? h.sm / h.sq : 0; };
export const holdingValue = (m, sym) => { const h = m.holdings[sym]; return h.qty ? Math.max(0, h.qty * m.prices[sym] - h.debt) : 0; }; // 롱 순자산(차입금 차감)
export const shortValue = (m, sym) => { const h = m.holdings[sym]; return h.sq ? Math.max(0, h.sl + h.sm - h.sq * m.prices[sym]) : 0; }; // 숏 평가액(증거금+손익)
export const shortPnl = (m, sym) => { const h = m.holdings[sym]; return h.sq ? h.sm - h.sq * m.prices[sym] : 0; };
export const totalAssets = (m) => m.cash + STOCKS.reduce((a, s) => a + holdingValue(m, s.sym) + shortValue(m, s.sym), 0);
export const profitRate = (m) => (totalAssets(m) / (m.start || CFG.START_CASH) - 1) * 100; // start: 비자금 보상을 포함한 시작 자금
export const goalRate = (m) => (totalAssets(m) / CFG.GOAL_CASH) * 100;

// 강제 청산: 롱은 평가액이 차입금 이하, 숏은 손실이 증거금 이상이면 포지션이 사라진다(전액 손실).
export function liquidate(m) {
  const out = [];
  for (const s of STOCKS) {
    const h = m.holdings[s.sym], p = m.prices[s.sym];
    if (h.qty > 0 && h.qty * p <= h.debt) { h.qty = 0; h.cost = 0; h.debt = 0; out.push(s.sym); }
    else if (h.sq > 0 && h.sq * p >= h.sl + h.sm) { h.sq = 0; h.sm = 0; h.sl = 0; out.push(s.sym); }
  }
  return out;
}

// 청산가: 이 가격에 닿으면 포지션이 전액 청산된다. 포지션이 없으면 0.
export function liqPrice(m, sym) {
  const h = m.holdings[sym];
  if (h.qty > 0 && h.debt > 0) return h.debt / h.qty;
  if (h.sq > 0) return (h.sl + h.sm) / h.sq;
  return 0;
}
// 현재가에서 청산가까지 남은 거리(비율, 0.1 = 10%). 청산 위험이 없는 포지션은 Infinity.
export function liqDistance(m, sym) {
  const lp = liqPrice(m, sym); if (!lp) return Infinity;
  return Math.abs(lp - m.prices[sym]) / m.prices[sym];
}

// ── 지정가 주문: 가격이 지정가에 닿으면 그 시점 현재가(지정가 이하/이상)로 체결된다.
// 매수·환매는 현재가 ≤ 지정가, 매도·공매도는 현재가 ≥ 지정가. 체결 시 현금이 모자라면 주문은 취소된다.
// 공매도만은 낼 때보다 오른 값에 체결되어 증거금이 더 든다: 낼 때(ref) 감당할 수 있던 수량이면 모자란 만큼만 줄여 체결한다(MAX로 건 주문이 늘 취소되지 않게).
export const ORDER_FN = { buy, sell, short: shortOpen, cover: shortCover };
const crosses = (side, price, limit) => (side === 'buy' || side === 'cover' ? price <= limit : price >= limit);
export function placeLimit(m, sym, side, qty, limit, lev = 1) {
  qty = Math.floor(Number(qty)); limit = Math.round(Number(limit));
  if (!ORDER_FN[side]) return fail('알 수 없는 주문입니다.');
  if (!Number.isFinite(qty) || qty <= 0) return fail('수량을 1 이상 정수로 입력하세요.');
  if (!Number.isFinite(limit) || limit < 1) return fail('지정가를 1원 이상으로 입력하세요.');
  if (!m.listed[sym]) return fail('아직 상장되지 않은 종목입니다.');
  if ((side === 'buy' || side === 'short') && Math.floor(Number(lev)) > maxLevOf(sym)) return fail(`${sym}은(는) 최대 ${maxLevOf(sym)}배까지 가능합니다.`);
  const h = m.holdings[sym];
  if (side === 'sell' && h.qty < qty) return fail('지정가 매도: 보유 수량이 부족합니다.');
  if (side === 'cover' && h.sq < qty) return fail('지정가 환매: 숏 수량이 부족합니다.');
  if (crosses(side, m.prices[sym], limit)) { // 이미 지정가보다 유리한 가격 → 즉시 체결
    const r = ORDER_FN[side](m, sym, qty, lev, 'limit');
    return r.ok ? { ...r, immediate: true } : r;
  }
  if (!m.orders) m.orders = [];
  const o = { id: m.nextId = (m.nextId || 1) + 1, sym, side, qty, limit, lev: levOf(lev, sym), ref: m.prices[sym] };
  m.orders.push(o);
  return { ok: true, pending: true, order: o };
}
export function cancelOrder(m, id) {
  const i = (m.orders || []).findIndex((o) => o.id === id);
  if (i < 0) return false;
  m.orders.splice(i, 1); return true;
}
// 매 틱: 지정가에 닿은 주문을 체결한다. [{ order, r }] (r.ok=false면 체결 실패로 취소됨)
export function checkLimits(m) {
  const out = [];
  if (!m.orders || !m.orders.length) return out;
  for (const o of m.orders.slice()) {
    if (!m.listed[o.sym] || !crosses(o.side, m.prices[o.sym], o.limit)) continue;
    const trim = o.side === 'short' && o.qty <= maxShort(m, o.sym, o.lev, Math.min(o.limit, o.ref || o.limit));
    const r = ORDER_FN[o.side](m, o.sym, trim ? Math.max(1, Math.min(o.qty, maxShort(m, o.sym, o.lev))) : o.qty, o.lev, 'limit');
    cancelOrder(m, o.id); out.push({ order: o, r });
  }
  return out;
}
