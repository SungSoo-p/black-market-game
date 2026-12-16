import { CFG, STOCKS } from './config.js';

const newCandle = (p) => ({ o: p, h: p, l: p, c: p, v: 0, n: 0 });
// 난수 3개를 더해 종 모양에 가까운 변동폭을 만든다 (-3 ~ 3)
const noise = (rnd) => (rnd() + rnd() + rnd() - 1.5) * 2;

export function createMarket(rnd = Math.random) {
  const m = { prices: {}, ref: {}, listed: {}, candles: {}, cur: {}, drifts: [], holdings: {}, cash: CFG.START_CASH, tickN: 0 };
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
      list.push(c);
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

export const maxLevOf = (sym) => Math.min(CFG.MAX_LEV, STOCKS.find((x) => x.sym === sym)?.maxLev || 1);
const levOf = (lev, sym) => Math.min(sym ? maxLevOf(sym) : CFG.MAX_LEV, Math.max(1, Math.floor(Number(lev)) || 1));

// 레버리지 롱: 진입 금액/배율만 현금으로 내고 나머지는 차입(debt). 청산 시 차입금을 먼저 갚는다.
export function buy(m, sym, qty, lev = 1) {
  qty = Math.floor(Number(qty));
  if (!Number.isFinite(qty) || qty <= 0) return fail('수량을 1 이상 정수로 입력하세요.');
  if (!m.listed[sym]) return fail('아직 상장되지 않은 종목입니다.');
  if (Math.floor(Number(lev)) > maxLevOf(sym)) return fail(`${sym}은(는) 최대 ${maxLevOf(sym)}배까지 가능합니다.`);
  lev = levOf(lev, sym);
  const price = m.prices[sym], total = qty * price, own = Math.ceil(total / lev);
  if (own > m.cash) return fail('현금이 부족합니다.');
  const h = m.holdings[sym];
  if (h.sq > 0) return fail('이 종목은 숏 포지션이 있습니다. 먼저 환매하세요.');
  m.cash -= own; h.qty += qty; h.cost += total; h.debt += total - own;
  return { ok: true, qty, price, total: own };
}

export function sell(m, sym, qty) {
  qty = Math.floor(Number(qty));
  if (!Number.isFinite(qty) || qty <= 0) return fail('수량을 1 이상 정수로 입력하세요.');
  const h = m.holdings[sym];
  if (qty > h.qty) return fail('보유 수량이 부족합니다.');
  const price = m.prices[sym], total = qty * price, all = qty === h.qty;
  const debt = all ? h.debt : Math.round((h.debt * qty) / h.qty), ret = Math.max(0, total - debt);
  h.cost = all ? 0 : Math.round((h.cost * (h.qty - qty)) / h.qty);
  h.debt -= debt; h.qty -= qty; m.cash += ret;
  return { ok: true, qty, price, total: ret };
}

// 숏(공매도): 진입 금액 × SHORT_MARGIN 만큼 현금을 증거금으로 묶는다(레버리지 없음, 오히려 여유분을 더 묶음).
// 환매 시 돌려받는 금액 = 증거금 + (진입가 - 현재가) × 수량. 손실은 증거금까지만(0 미만 없음).
const marginOf = (total, lev = 1, sym) => Math.round((total * CFG.SHORT_MARGIN) / levOf(lev, sym));
export function shortOpen(m, sym, qty, lev = 1) {
  qty = Math.floor(Number(qty));
  if (!Number.isFinite(qty) || qty <= 0) return fail('수량을 1 이상 정수로 입력하세요.');
  if (!m.listed[sym]) return fail('아직 상장되지 않은 종목입니다.');
  if (Math.floor(Number(lev)) > maxLevOf(sym)) return fail(`${sym}은(는) 최대 ${maxLevOf(sym)}배까지 가능합니다.`);
  const h = m.holdings[sym];
  if (h.qty > 0) return fail('이 종목은 롱 보유 중입니다. 먼저 매도하세요.');
  const price = m.prices[sym], total = qty * price, lock = marginOf(total, lev, sym);
  if (lock > m.cash) return fail(`증거금(진입 금액의 ${Math.round((CFG.SHORT_MARGIN / levOf(lev, sym)) * 100)}%)이 부족합니다.`);
  m.cash -= lock; h.sq += qty; h.sm += total; h.sl += lock;
  return { ok: true, qty, price, total: lock };
}

export function shortCover(m, sym, qty) {
  qty = Math.floor(Number(qty));
  if (!Number.isFinite(qty) || qty <= 0) return fail('수량을 1 이상 정수로 입력하세요.');
  const h = m.holdings[sym];
  if (qty > h.sq) return fail('숏 수량이 부족합니다.');
  const price = m.prices[sym], total = qty * price, all = qty === h.sq;
  const entry = all ? h.sm : Math.round((h.sm * qty) / h.sq), lock = all ? h.sl : Math.round((h.sl * qty) / h.sq);
  const ret = Math.max(0, lock + entry - total);
  h.sm -= entry; h.sl -= lock; h.sq -= qty; m.cash += ret;
  return { ok: true, qty, price, total: ret, pnl: entry - total };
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

export const maxBuy = (m, sym, lev = 1) => Math.floor((m.cash * levOf(lev, sym)) / m.prices[sym]);
export const maxShort = (m, sym, lev = 1) => Math.floor((m.cash * levOf(lev, sym)) / (m.prices[sym] * CFG.SHORT_MARGIN));
export const avgPrice = (m, sym) => { const h = m.holdings[sym]; return h.qty ? h.cost / h.qty : 0; };
export const avgShortPrice = (m, sym) => { const h = m.holdings[sym]; return h.sq ? h.sm / h.sq : 0; };
export const holdingValue = (m, sym) => { const h = m.holdings[sym]; return h.qty ? Math.max(0, h.qty * m.prices[sym] - h.debt) : 0; }; // 롱 순자산(차입금 차감)
export const shortValue = (m, sym) => { const h = m.holdings[sym]; return h.sq ? Math.max(0, h.sl + h.sm - h.sq * m.prices[sym]) : 0; }; // 숏 평가액(증거금+손익)
export const shortPnl = (m, sym) => { const h = m.holdings[sym]; return h.sq ? h.sm - h.sq * m.prices[sym] : 0; };
export const totalAssets = (m) => m.cash + STOCKS.reduce((a, s) => a + holdingValue(m, s.sym) + shortValue(m, s.sym), 0);
export const profitRate = (m) => (totalAssets(m) / CFG.START_CASH - 1) * 100;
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
