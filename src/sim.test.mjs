// node src/sim.test.mjs  — 로직만 헤드리스로 검증
import { createState, advance, startHide, hideSeconds, hideCooldown, doorCue, stealRate, rewardPicks, addPerk, canPick, lockDoor, lockedSide, lockCooldownLeft, hushed, beforeHush, handleAt, answerPhone, takeOffer, hangUp, breakMute, isDark, causeOf } from './events.js';
import { buy, sell, shortOpen, shortCover, sellAll, totalAssets, liquidate, maxBuy, maxShort, accrueInterest } from './market.js';
import assert from 'node:assert';
import { CFG } from './config.js';
import { placeLimit, checkLimits, cancelOrder, feeOf } from './market.js';
import { createRig, Motion, Hall, ACTS, HALL_Z, HITS, DOOR_X, GATE, VISIT, HIP } from './motion.js';
import { story, won } from './paper.js';
const FEE = CFG.FEE_RATE; CFG.FEE_RATE = 0; // 기존 검사는 수수료 0으로, 아래 수수료 검사에서 되돌린다
let x = 7; const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
function run(name, plan) {
  const s = createState(rnd); let end = null;
  for (let t = 0; t < 400 && !s.ending; t++) { plan(s, t); for (const e of advance(s, 1, rnd)) if (e.type === 'ending') end = e.ending; }
  console.log(name.padEnd(22), end, 'cash', Math.round(s.market.cash));
  return { s, end };
}
const autoHide = (s) => { s.crouch = s.mon.inside; /* 들어와 있는 동안 숙이고 나가면 일어선다 */ if (s.mon.pos >= 3 && s.mon.rattled) startHide(s); }; // 손잡이 신호에 맞춰 숨는다
run('현금만', () => {});
run('현금만+자동은신', autoHide);
run('HELIX 풀매수', (s, t) => { if (t === 1) buy(s.market, 'HELIX', Math.floor(s.market.cash / s.market.prices.HELIX)); });
run('TUNG 풀매수', (s, t) => { if (t === 181) buy(s.market, 'TUNG', Math.floor(s.market.cash / s.market.prices.TUNG)); });
run('TUNG 풀+자동은신', (s, t) => { if (t === 181) buy(s.market, 'TUNG', Math.floor(s.market.cash / s.market.prices.TUNG)); autoHide(s); });
run('ORION 매매+마감매도', (s, t) => { if (t === 1) buy(s.market, 'ORION', Math.floor(s.market.cash / s.market.prices.ORION)); if (t === 350) sellAll(s.market); autoHide(s); });
// 정확성
const s = createState(rnd); const m = s.market;
assert.equal(buy(m, 'ORION', 0).ok, false); assert.equal(buy(m, 'TUNG', 1).ok, false);
assert.equal(sell(m, 'ORION', 1).ok, false);
const cash0 = m.cash; buy(m, 'ORION', 10); assert.equal(m.cash, cash0 - 10 * m.prices.ORION);
sell(m, 'ORION', 10); assert.equal(m.holdings.ORION.qty, 0); assert.equal(m.holdings.ORION.cost, 0);
assert(m.cash >= 0); assert.equal(Math.round(totalAssets(m)), m.cash);
console.log('정확성 검사 통과');

// 괴물: 위험 0이어도 무작위로 나타나고, 문 앞에서 숨지 않으면 BAD, 숨으면 물러간다
{
  const a = run('괴물 무대응', () => {}); assert.equal(a.end, 'BAD');
  const b = run('괴물 은신 대응', autoHide); assert.notEqual(b.end, 'BAD');
  const c = createState(rnd); c.elapsedTime = 30; c.mon.cooldownUntil = 0; c.nextMonTick = 30; let seen = 0;
  for (let i = 0; i < 200 && !seen; i++) { for (const e of advance(c, 1, rnd)) if (e.type === 'monMove') seen++; if (c.ending) break; }
  assert(seen > 0, '위험 요소 없이도 무작위 출현'); assert.equal('risk' in c, false, '위험 게이지 제거');
  console.log('괴물 검사 통과');
}

// 숏(공매도): 증거금(진입 금액의 150%) 묶임, 하락 시 이익, 상승 시 손실(증거금 한도), 롱과 동시 보유 불가
{
  const K = 1.5, m = createState(rnd).market; const c0 = m.cash, p = m.prices.ORION;
  assert.equal(shortOpen(m, 'ORION', 0).ok, false); assert.equal(shortCover(m, 'ORION', 1).ok, false);
  assert.equal(shortOpen(m, 'TUNG', 1).ok, false);
  assert.equal(shortOpen(m, 'ORION', Math.floor(c0 / p / K) + 1).ok, false, '증거금 초과 불가');
  assert.equal(shortOpen(m, 'ORION', 10).ok, true); assert.equal(m.cash, c0 - Math.round(10 * p * K));
  assert.equal(Math.round(totalAssets(m)), c0, '진입 직후 총자산 불변');
  assert.equal(buy(m, 'ORION', 1).ok, false, '숏 중 롱 매수 불가');
  m.prices.ORION = Math.round(p * 0.8);
  assert.equal(Math.round(totalAssets(m)), c0 + 10 * (p - m.prices.ORION));
  const r = shortCover(m, 'ORION', 4); assert.equal(r.pnl, 4 * (p - m.prices.ORION));
  assert.equal(shortCover(m, 'ORION', 7).ok, false);
  m.prices.ORION = p * 5; assert(totalAssets(m) >= m.cash);
  shortCover(m, 'ORION', 6); assert.equal(m.holdings.ORION.sq, 0); assert.equal(m.holdings.ORION.sl, 0); assert(m.cash >= 0);
  const m2 = createState(rnd).market; buy(m2, 'ORION', 5); assert.equal(shortOpen(m2, 'ORION', 1).ok, false, '롱 중 숏 불가');
  shortOpen(m2, 'NEXUS', 3); const back = sellAll(m2); assert(back > 0); assert.equal(m2.holdings.NEXUS.sq, 0);
  console.log('숏 검사 통과');
}

{ // 레버리지 · 강제청산 · 파산
  const s = createState(rnd), m = s.market, p = m.prices.ORION, c0 = m.cash;
  assert.equal(maxBuy(m, 'ORION', 5), Math.floor(c0 * 5 / p)); // ORION 최대 5배
  assert.equal(buy(m, 'ORION', Math.floor(c0 * 5 / p) + 1, 5).ok, false, '배율 초과 불가');
  assert.equal(maxBuy(m, 'ORION', 10), Math.floor(c0 * 5 / p), '종목 상한(5배)을 넘는 배율은 상한으로 잘린다');
  const q = 100; buy(m, 'ORION', q, 5);
  assert.equal(m.cash, c0 - Math.ceil(q * p / 5)); assert.equal(m.holdings.ORION.debt, q * p - Math.ceil(q * p / 5));
  assert.equal(totalAssets(m), c0, '진입 직후 자산 불변');
  m.prices.ORION = Math.round(p * 1.1); const t1 = totalAssets(m); assert(t1 > c0, '5x 롱 10% 상승 = 50% 수익');
  assert(Math.abs((t1 - c0) / (q * p / 5) - 0.5) < 0.02);
  sell(m, 'ORION', q); assert.equal(m.holdings.ORION.debt, 0); assert(m.cash > c0);
  buy(m, 'ORION', 50, 5); m.prices.ORION = Math.round(p * 0.78); // 5x 청산가는 약 20% 아래
  assert.deepEqual(liquidate(m), ['ORION']); assert.equal(m.holdings.ORION.qty, 0);
  const s2 = createState(rnd), m2 = s2.market; shortOpen(m2, 'NEXUS', 10, 5); m2.prices.NEXUS *= 2; assert.deepEqual(liquidate(m2), ['NEXUS']);
  // 파산 → 괴물 즉시 문 앞, 은신 불가, 습격
  const s3 = createState(rnd); s3.market.cash = 1000; advance(s3, 1, rnd);
  assert(s3.mon.doomed && s3.mon.pos === 3); assert.equal(startHide(s3).ok, false);
  let end = null; for (let i = 0; i < 6 && !end; i++) for (const e of advance(s3, 1, rnd)) if (e.type === 'ending') end = e.ending;
  assert.equal(end, 'BAD');
  // 숨어 있는 동안의 파산: 어느 순간이든 곧 습격으로 끝난다. 뒤지는 중이면 나간 뒤에 되돌아오고, 사물함 안이면 사물함이 열린다(숨은 채 출입문 습격이 나오지 않는다)
  for (const when of ['문고리', '뒤지는 중', '빈 복도']) {
    const s = createState(rnd), m = s.mon, ev = []; Object.assign(s, { elapsedTime: 60, nextTick: 61, nextMonTick: 61, newsIdx: s.news.length }); if (when !== '빈 복도') Object.assign(m, { side: 'L', pos: 3, attackAt: 66, graceLen: 6 });
    let broke = 0; while (!s.ending && s.elapsedTime < 90) {
      for (const e of advance(s, 1 / 60, () => 0.99)) { ev.push(e.type); if (e.type === 'doorBurst') assert(!s.hiding, '숨은 채 출입문 습격'); if (e.type === 'doom') assert(!m.inside); }
      if (!s.hiding && !broke && (when === '빈 복도' ? s.elapsedTime > 61 : m.rattled && s.elapsedTime > handleAt(s))) startHide(s);
      if (s.hiding && !broke && (when === '뒤지는 중' ? m.inside : when === '문고리' ? s.elapsedTime > handleAt(s) + 0.5 : s.elapsedTime > 62)) { broke = s.elapsedTime; s.market.cash = 0; }
    }
    assert(broke && m.doomed && s.ending === 'BAD', `파산(${when}) 뒤 습격이 없다`); assert(s.elapsedTime - broke < 13, when); assert(ev.includes(when === '뒤지는 중' ? 'doorBurst' : 'lockerBurst'), when);
  }
  console.log('레버리지·파산 검사 통과');
}

{ // 종목별 최대 배율 · 레버리지 이자
  const s = createState(rnd), m = s.market;
  assert.equal(buy(m, 'HELIX', 1, 6).ok, false, 'HELIX 5x 초과 불가'); assert.equal(buy(m, 'HELIX', 1, 5).ok, true);
  assert.equal(shortOpen(m, 'NEXUS', 1, 6).ok, false, 'NEXUS 5x 초과 불가'); assert.equal(shortOpen(m, 'NEXUS', 1, 5).ok, true);
  m.listed.TUNG = true; assert.equal(buy(m, 'TUNG', 1, 4).ok, false, 'TUNG 3x 초과 불가'); assert.equal(buy(m, 'TUNG', 1, 3).ok, true);
  const d0 = m.holdings.HELIX.debt, sl0 = m.holdings.NEXUS.sl; accrueInterest(m);
  assert(m.holdings.HELIX.debt > d0, '롱 이자: 차입금 증가'); assert(m.holdings.NEXUS.sl < sl0, '숏 이자: 증거금 감소');
  const m3 = createState(rnd).market; shortOpen(m3, 'ORION', 5, 1); const sl1 = m3.holdings.ORION.sl; accrueInterest(m3); assert.equal(m3.holdings.ORION.sl, sl1, '1x 숏은 이자 없음');
  console.log('종목별 배율·이자 검사 통과');
}

{ // 수수료 · 지정가 · 체결 기록
  CFG.FEE_RATE = FEE;
  const m = createState(rnd).market, p = m.prices.ORION, c0 = m.cash;
  const r = buy(m, 'ORION', 100); assert.equal(r.fee, Math.round(100 * p * FEE)); assert.equal(m.cash, c0 - 100 * p - r.fee, '매수 수수료');
  const r2 = sell(m, 'ORION', 100); assert.equal(m.cash, c0 - r.fee - r2.fee, '왕복 = 수수료만큼 손실');
  assert(buy(m, 'ORION', maxBuy(m, 'ORION')).ok, 'MAX 수량은 수수료 포함해 체결 가능');
  sellAll(m); assert.equal(m.fills.at(-1).side, 'sell'); assert.equal(m.fills.at(-2).side, 'buy');
  // 지정가 매수: 현재가보다 낮게 → 대기, 가격이 내려오면 체결
  const m2 = createState(rnd).market, q = m2.prices.NEXUS, lim = Math.round(q * 0.95);
  const o = placeLimit(m2, 'NEXUS', 'buy', 10, lim); assert(o.ok && o.pending); assert.equal(m2.orders.length, 1);
  assert.equal(checkLimits(m2).length, 0, '지정가 미도달');
  m2.prices.NEXUS = lim - 10; const f = checkLimits(m2); assert.equal(f.length, 1); assert(f[0].r.ok); assert.equal(m2.holdings.NEXUS.qty, 10); assert.equal(m2.orders.length, 0);
  assert.equal(m2.fills.at(-1).how, 'limit');
  // 지정가 매도: 현재가보다 높게 → 대기, 오르면 체결
  placeLimit(m2, 'NEXUS', 'sell', 10, lim + 500); m2.prices.NEXUS = lim + 600; assert(checkLimits(m2)[0].r.ok); assert.equal(m2.holdings.NEXUS.qty, 0);
  // 이미 유리한 지정가는 즉시 체결, 취소, 잘못된 주문
  assert(placeLimit(m2, 'ORION', 'buy', 1, m2.prices.ORION + 1000).immediate);
  const o2 = placeLimit(m2, 'ORION', 'short', 1, m2.prices.ORION * 2).order; assert(cancelOrder(m2, o2.id)); assert.equal(m2.orders.length, 0);
  assert.equal(placeLimit(m2, 'HELIX', 'sell', 1, 99999).ok, false, '보유 없이 지정가 매도 불가');
  // 지정가 공매도 MAX: 지정가를 넘겨 체결돼도 취소되지 않고 모자란 만큼만 줄어든다. 현금을 다른 데 쓴 주문은 취소
  let y = 99; const rn = () => (y = (y * 16807) % 2147483647) / 2147483647;
  for (const now of [false, true]) for (const lev of [1, 5]) {
    const a = createState(rn).market, pr = a.prices.NEXUS, li = Math.round(pr * 1.02), n = maxShort(a, 'NEXUS', lev, now ? pr : li);
    assert(placeLimit(a, 'NEXUS', 'short', n, li, lev).pending); a.prices.NEXUS = li + 300; const g = checkLimits(a)[0];
    assert(g.r.ok, '지정가 공매도 MAX는 지정가를 조금 넘겨도 체결'); assert(g.r.qty <= n && g.r.qty > n * 0.95, `줄어든 수량 ${n} → ${g.r.qty}`); assert(a.cash >= 0); assert.equal(a.orders.length, 0);
    const b = createState(rn).market; placeLimit(b, 'NEXUS', 'short', maxShort(b, 'NEXUS', lev), Math.round(b.prices.NEXUS * 1.02), lev); buy(b, 'ORION', Math.floor(maxBuy(b, 'ORION') / 2)); b.prices.NEXUS = Math.round(b.prices.NEXUS * 1.02); assert.equal(checkLimits(b)[0].r.ok, false, '현금을 다른 데 쓴 주문은 취소');
  }
  // MAX 수량은 언제나 낼 수 있다: 싼 종목과 레버리지에서 반올림으로 1주 넘치지 않는다
  { const a = createState(rn).market, h = a.holdings.TUNG; a.listed.TUNG = true;
    for (let i = 0; i < 60000; i++) { Object.assign(h, { qty: 0, cost: 0, sq: 0, sm: 0, sl: 0, debt: 0 }); a.fills.length = 0; const c = a.cash = 1e6 + Math.floor(rn() * 3e7); a.prices.TUNG = 100 + Math.floor(rn() * 1400); const L = 1 + (i % 3), [mx, fn] = i % 2 ? [maxBuy, buy] : [maxShort, shortOpen], n = mx(a, 'TUNG', L);
      assert(fn(a, 'TUNG', n, L).ok, `MAX ${n}주 ${L}x @ ${a.prices.TUNG}, 현금 ${c}`); } }
  console.log('수수료·지정가 검사 통과');
}

{ // 은신 타이밍: 문을 여는 순간 사물함 안이어야 산다
  const at = (hideAt) => { const s = createState(rnd); s.elapsedTime = 100; s.nextTick = 101; s.nextMonTick = 101; s.newsIdx = 99;
    Object.assign(s.mon, { side: 'L', pos: 3, attackAt: 108, graceLen: 8, cooldownUntil: 1e9 }); let end = null, burst = 0, enter = 0, locker = 0;
    for (let i = 0; i < 200 && !end; i++) { if (Math.abs(s.elapsedTime - hideAt) < 0.06) startHide(s);
      for (const e of advance(s, 0.1, rnd)) { if (e.type === 'ending') end = e.ending; if (e.type === 'doorBurst') burst++; if (e.type === 'monEnter') enter++; if (e.type === 'lockerBurst') locker++; }
      if (s.mon.pos === 0 && !s.mon.cooldownUntil) break; if (s.elapsedTime > 118) break; }
    return { end, burst, enter, locker, pos: s.mon.pos };
  };
  const early = at(101), good = at(105), none = at(-1);
  assert.equal(early.end, 'BAD', '너무 일찍 숨으면 들킨다'); assert.equal(early.locker, 1, '사물함 철문이 벌컥'); assert.equal(early.burst, 0, '출입문 돌진은 아님');
  assert.equal(good.end, null, '신호(손잡이) 뒤에 숨으면 산다'); assert.equal(good.enter, 1); assert.equal(good.pos, 0, '뒤지다 떠남');
  assert.equal(none.end, 'BAD', '안 숨으면 죽음'); assert.equal(none.burst, 1); assert.equal(none.locker, 0); assert.equal(good.locker, 0);
  console.log('은신 타이밍 검사 통과');
}

// 스테이지: 06:00 현금 목표 달성 시 1~4단계는 CLEAR, 5단계는 GOOD. 목표 미달은 NORMAL. 현금이 목표에 닿으면 사냥 모드
{
  const endAt = (stage, cash) => { const s = createState(rnd, stage); s.market.cash = cash; s.mon.cooldownUntil = 1e9; s.elapsedTime = CFG.GAME_SECONDS - 0.5; s.nextTick = s.nextMonTick = 1e9; s.newsIdx = s.news.length; advance(s, 1, rnd); return s; };
  assert.equal(endAt(1, CFG.GOAL_CASH).ending, 'CLEAR'); assert.equal(endAt(4, CFG.GOAL_CASH).ending, 'CLEAR');
  assert.equal(endAt(CFG.STAGE.COUNT, CFG.GOAL_CASH).ending, 'GOOD'); assert.equal(endAt(3, CFG.GOAL_CASH - 1).ending, 'NORMAL');
  assert.equal(createState(rnd).stage, 1, '기본 1단계');
  const h = createState(rnd); h.market.cash = CFG.GOAL_CASH; const ev = advance(h, 1, rnd);
  assert.equal(h.hunt, true); assert.equal(ev.filter((e) => e.type === 'hunt').length, 1, '사냥 이벤트 1회');
  h.market.cash = 1; assert.equal(advance(h, 1, rnd).some((e) => e.type === 'hunt'), false, '다시 발동하지 않음'); assert.equal(h.hunt, true, '현금이 줄어도 유지');
  // 출현 빈도: 스테이지가 높을수록, 사냥 모드면 더 자주
  const spawns = (stage, hunt) => { let n = 0; for (let k = 0; k < 60; k++) { const s = createState(rnd, stage); s.hunt = hunt; s.market.cash = 5e6; // 목표 미만 현금: 사냥 모드는 hunt 값으로만 정한다 s.elapsedTime = 30; s.nextTick = s.nextMonTick = 31; s.newsIdx = s.news.length;
    for (let i = 0; i < 100; i++) { s.mon.attacked = false; s.ending = null; s.hiding = false; for (const e of advance(s, 1, rnd)) if (e.type === 'monMove' && e.pos === 1) n++; if (s.mon.pos) { s.mon.pos = 0; s.mon.cooldownUntil = 0; } } } return n; };
  const s1 = spawns(1, false), s5 = spawns(5, false), s5h = spawns(5, true);
  assert(s5 > s1 && s5h > s5, `출현 증가 ${s1} < ${s5} < ${s5h}`);
  for (const g of CFG.STAGE.SEARCH_GAP) assert(g > CFG.HIDE.COOLDOWN, '사무실 수색 후 대기 > 은신 재사용 대기');
  for (const c of CFG.STAGE.CUE) assert(CFG.MON.DOOR_CUE * c * CFG.HUNT_MODE.CUE < CFG.HIDE.SECONDS - 1, '신호 뒤 숨어도 문이 열릴 때 은신 중');
  // 신호가 짧아져도 신호 직후 숨으면 산다 (5단계 사냥 모드)
  { const s = createState(rnd, CFG.STAGE.COUNT); s.hunt = true; s.market.cash = 5e6; s.elapsedTime = 100; s.nextTick = s.nextMonTick = 1e9; s.newsIdx = s.news.length;
    s.mon.side = 'L'; s.mon.pos = 3; s.mon.attackAt = 110; let rat = null;
    for (let i = 0; i < 300 && !s.ending && s.mon.pos; i++) { s.crouch = s.mon.inside; for (const e of advance(s, 0.1, rnd)) if (e.type === 'doorRattle') { rat = s.elapsedTime; startHide(s); } }
    assert(rat && Math.abs(110 - rat - CFG.MON.DOOR_CUE * CFG.STAGE.CUE.at(-1) * CFG.HUNT_MODE.CUE) < 0.2, '짧아진 신호'); assert.equal(s.ending, null, '5단계 사냥에서도 신호 뒤 은신하면 생존'); }
  console.log(`스테이지·사냥 검사 통과 (출현 1단계 ${s1} / 5단계 ${s5} / 5단계 사냥 ${s5h})`);
}

// 들여다보기: 눈을 대고 있는 동안 숙이고(crouch) 있어야 산다. 발이 사라진 뒤에는 일어서도 된다
{
  const PE = CFG.PEEK; assert(PE.WARN >= 1.5, '숙일 여유'); assert(PE.LEAVE < PE.SEC[0]);
  // plan(u, m): 들어온 뒤 u초에 숙이고 있는지
  const visit = (plan, { stage = 2, p = 0, visits = 1, perks = {} } = {}) => { const seq = () => p, s = createState(rnd, stage, perks); s.market.cash = 1e7; s.visits = visits; s.elapsedTime = 100; s.nextTick = 1e9; s.nextMonTick = 101; s.newsIdx = s.news.length;
    Object.assign(s.mon, { side: 'L', pos: 3, attackAt: 110, cooldownUntil: 1e9 }); const ev = []; let peek = null, out = null, gone = null;
    for (let i = 0; i < 800 && !s.ending; i++) { const m = s.mon, u = m.inside ? s.elapsedTime - m.insideAt : -1; if (m.peekAt) peek = { at: m.peekAt - m.insideAt, end: m.peekEnd - m.insideAt, m0: m.insideAt };
      s.crouch = s.hiding && plan(u, peek, gone != null);
      for (const e of advance(s, 0.05, seq)) { ev.push(e.type); if (e.type === 'doorRattle') startHide(s); if (e.type === 'monLeave') gone = s.elapsedTime; if (e.type === 'hideEnd') out = s.elapsedTime; }
      if (out != null) break; }
    return { s, ev, peek, out, gone, n: (k) => ev.filter((x) => x === k).length }; };
  const down = (u) => u >= 0;
  const ok = visit(down); assert(ok.peek, '들여다본다'); assert.equal(ok.s.ending, null, '숙이고 있으면 산다'); assert.equal(ok.n('steal'), 1); assert.equal(ok.n('hideEnd'), 1); assert(ok.out - ok.gone < 0.11, '나간 뒤 일어서면 바로 사물함에서 나온다');
  const up = visit(() => false); assert.equal(up.s.ending, 'BAD', '서 있으면 눈이 마주친다'); assert(up.s.mon.spotted); assert.equal(up.n('lockerBurst'), 1);
  const soon = visit((u, p) => u >= 0 && (!p || u < p.end - 0.8)); assert.equal(soon.s.ending, 'BAD', '가기 전에 일어서면 죽는다');
  const late = visit((u, p) => u >= 0 && (!p || u < p.at + 0.15)); assert.equal(late.s.ending, 'BAD');
  const just = visit((u, p) => u >= 0 && (!p || u < p.end + 0.05)); assert.equal(just.s.ending, null, '눈을 뗀 뒤에는 일어서도 산다');
  const warn = visit((u, p) => u >= PE.WARN + 0.2); assert.equal(warn.s.ending, null, '눈을 댄 직후에 숙여도 산다(SEEN 여유)');
  const hold = visit(() => true); assert.equal(hold.s.ending, null); assert(Math.abs(hold.out - hold.gone - PE.STAY) < 0.11, '계속 숙이고 있으면 STAY초 뒤 저절로 나온다'); assert.equal(hold.n('hideEnd'), 1); assert.equal(hold.n('steal'), 1);
  assert(hold.s.mon.cooldownUntil >= hold.out + CFG.HIDE.COOLDOWN, '늦게 나와도 은신 대기보다 먼저 다시 오지 않는다');
  const none = visit(() => false, { p: 0.99 }); assert.equal(none.peek, null, '늘 들여다보지는 않는다'); assert.equal(none.s.ending, null, '지나가기만 하면 서 있어도 산다');
  const first = visit(() => false, { stage: 1, visits: 0 }); assert.equal(first.peek, null, '1단계 첫 방문에는 들여다보지 않는다'); assert.equal(first.s.ending, null); assert.equal(first.s.visits, 1);
  assert(visit(down, { stage: 1, visits: 1 }).peek, '1단계도 두 번째부터는 들여다본다');
  // 신호에 숨고, 들어와 있는 동안 숙이는 플레이어는 밤새 죽지 않는다(피할 수 없는 죽음이 없다). 숙이지 않으면 들킨다
  const nightRun = (stage, crouch) => { const s = createState(rnd, stage); s.market.cash = 5e6; s.newsIdx = s.news.length; let peeks = 0, vis = 0; while (!s.ending) { s.crouch = crouch(s); if (s.mon.rattled && !s.hiding && s.elapsedTime >= handleAt(s)) startHide(s); for (const e of advance(s, 0.1, rnd)) if (e.type === 'monEnter') { vis++; if (e.peek) peeks++; } } return [s.ending, peeks, vis]; };
  let pk = 0, vs = 0, dead = 0, lazy = 0; for (let k = 0; k < 150; k++) { const [e, p, v] = nightRun(1 + (k % 5), (s) => k % 2 ? s.mon.inside : s.hiding); pk += p; vs += v; if (e === 'BAD') dead++; if (nightRun(1 + (k % 5), () => false)[0] === 'BAD') lazy++; }
  assert.equal(dead, 0, '숙이면 죽지 않는다'); assert(lazy > 30, '숙이지 않으면 위험하다');
  console.log(`들여다보기 검사 통과 (방문 ${vs}회 중 ${pk}회, 한 번도 안 숙이면 150판 중 ${lazy}판 사망)`);
}

// 강탈: 신호 뒤 숨어 넘기면 괴물이 사무실을 뒤지고 현금 일부를 가져간다(보유 주식은 그대로)
{
  const run1 = (stage, perks) => { const s = createState(rnd, stage, perks); s.market.cash = 1e7; buy(s.market, 'ORION', 10); const c0 = s.market.cash, q0 = s.market.holdings.ORION.qty;
    s.elapsedTime = 100; s.nextTick = s.nextMonTick = 1e9; s.newsIdx = s.news.length; s.mon.side = 'L'; s.mon.pos = 3; s.mon.attackAt = 110; let st = null;
    for (let i = 0; i < 300 && !s.ending && s.mon.pos; i++, s.crouch = s.mon.inside) for (const e of advance(s, 0.1, rnd)) { if (e.type === 'doorRattle') startHide(s); if (e.type === 'steal') st = e.amount; }
    return { s, c0, st, q0 }; };
  const a = run1(1, {});
  assert.equal(a.s.ending, null); assert.equal(a.st, Math.floor(a.c0 * CFG.STEAL[0])); assert.equal(a.s.market.cash, a.c0 - a.st); assert.equal(a.s.stolen, a.st); assert.equal(a.s.market.holdings.ORION.qty, a.q0, '주식은 무사');
  const b = run1(5, { safe: 2 }); assert.equal(b.st, Math.floor(b.c0 * CFG.STEAL[4] * 0.25), '금고 2단계 = 1/4');
  console.log('강탈 검사 통과');
}

// 초과 수익 보상
{
  const U = CFG.REWARD.UNIT, G = CFG.GOAL_CASH;
  assert.equal(rewardPicks(G), 0); assert.equal(rewardPicks(G + U - 1), 0); assert.equal(rewardPicks(G + U), 1); assert.equal(rewardPicks(G + 100 * U), CFG.REWARD.MAX); assert.equal(rewardPicks(0), 0);
  const p = {}; assert(addPerk(p, 'hide')); assert(addPerk(p, 'hide')); assert.equal(addPerk(p, 'hide'), false, '최대치'); assert.equal(addPerk(p, 'nope'), false); assert.equal(canPick(p, 'cue'), true);
  const P = CFG.REWARD.PERKS, base = createState(rnd, 1), s = createState(rnd, 1, { hide: 2, cool: 2, cash: 3, cue: 2, cctv: 1 });
  assert.equal(s.market.cash, CFG.START_CASH + 3 * P.cash.cash); assert.equal(s.market.start, s.market.cash);
  assert.equal(hideSeconds(s), CFG.HIDE.SECONDS + 2 * P.hide.sec); assert.equal(hideCooldown(s), CFG.HIDE.COOLDOWN - 2 * P.cool.sec);
  assert(doorCue(s) > doorCue(base) && doorCue(s) <= hideSeconds(s) - CFG.REWARD.CUE_MARGIN, '신호 연장은 은신 시간 안');
  const c = createState(rnd, 1, { cue: 2 }); assert(doorCue(c) <= hideSeconds(c) - CFG.REWARD.CUE_MARGIN + 1e-9, '은신 보상 없이 신호만 올려도 상한');
  for (const g of CFG.STAGE.SEARCH_GAP) assert(g > CFG.HIDE.COOLDOWN, '보상이 없어도 수색 대기 > 재사용 대기');
  assert.equal(stealRate(createState(rnd, 3, { safe: 1 })), CFG.STEAL[2] * 0.5);
  assert.notEqual(base.perks, s.perks); const src = { hide: 1 }, s2 = createState(rnd, 2, src); s2.perks.hide = 2; assert.equal(src.hide, 1, '보상 객체 복사');
  console.log('보상 검사 통과');
}

// 가짜 노크: 괴물 없이 노크만. 진행 중엔 진짜가 안 나오고, 속아서 숨어도 피할 수 없는 죽음이 없다
{
  assert(CFG.MON.FAKE_GAP > CFG.HIDE.COOLDOWN, '가짜 뒤 대기 > 은신 재사용 대기');
  let fakes = 0, ends = 0, bad = 0, heardFake = 0, spawnDuring = 0;
  for (let k = 0; k < 120; k++) {
    const s = createState(rnd, 1 + (k % 5)); s.market.cash = 5e6; s.newsIdx = s.news.length; // 사냥 모드 없이
    let fake = false;
    while (!s.ending && s.elapsedTime < CFG.GAME_SECONDS) {
      s.crouch = s.mon.inside;
      for (const e of advance(s, 0.1, rnd)) {
        if (e.type === 'fakeKnock') { fakes++; fake = true; assert(s.metDoor, '가짜 노크는 진짜가 문 앞에 온 뒤에만'); assert.equal(s.mon.pos, 0); assert(s.mon.cooldownUntil >= s.mon.fakeUntil + CFG.MON.FAKE_GAP - 1e-9, '가짜 뒤 진짜 대기'); }
        if (e.type === 'fakeEnd') { ends++; fake = false; }
        if (e.type === 'doorRattle') startHide(s); // 진짜 신호에는 숨는다(재사용 대기 중이면 실패)
      }
      if (fake && s.mon.pos) spawnDuring++;
      // 최악의 플레이어: 가짜 노크가 멈추는 순간 속아서 숨는다
      if (fake && !s.hiding && s.elapsedTime >= s.mon.fakeKnockEnd) { startHide(s); if (s.mon.heard) heardFake++; }
    }
    if (s.ending === 'BAD') bad++;
  }
  assert(fakes > 20, `가짜 노크가 나온다 (${fakes})`); assert(ends >= fakes - 120, '가짜가 끝난다');
  assert.equal(spawnDuring, 0, '가짜 노크 중 진짜 출현 없음'); assert.equal(heardFake, 0, '가짜 중 숨어도 들키지 않음');
  assert.equal(bad, 0, '가짜에 속아 숨어도 진짜 신호에 숨으면 생존');
  console.log(`가짜 노크 검사 통과 (120판 ${fakes}회, 속아 숨어도 사망 0)`);
}

// 문 잠그기: 잠긴 쪽 괴물은 문 앞에 못 오고 물러간다(강탈 없음). 반대쪽·문 앞·재사용 대기는 소용없음
{
  const mk = (side, pos) => { const s = createState(rnd, 1); s.market.cash = 5e6; s.newsIdx = s.news.length; s.elapsedTime = 100; s.nextTick = s.nextMonTick = 1e9;
    Object.assign(s.mon, { side, pos, moveAt: 101, glitchUntil: 0 }); return s; };
  const run = (s, sec) => { const ev = []; for (let i = 0; i < sec * 10; i++) ev.push(...advance(s, 0.1, () => 0.99)); return ev; }; // 0.99: 되돌아가기·건너뛰기 없음
  // 맞는 쪽을 잠그면 문 앞(3)으로 오는 순간 물러간다
  { const s = mk('L', 2); assert.equal(lockDoor(s, 'L').ok, true); assert.equal(lockedSide(s), 'L'); const ev = run(s, 3);
    assert(ev.some((e) => e.type === 'lockRepel' && e.side === 'L'), '잠긴 문에서 물러감'); assert.equal(s.mon.pos, 0); assert(!ev.some((e) => e.type === 'steal')); }
  // 반대쪽을 잠그면 그대로 문 앞에 온다
  { const s = mk('L', 2); lockDoor(s, 'R'); const ev = run(s, 3); assert.equal(s.mon.pos, 3, '반대쪽 잠금은 소용없음'); assert(!ev.some((e) => e.type === 'lockRepel')); }
  // 이미 문 앞이면 잠기지 않고 재사용 대기도 쓰지 않는다(신호에 숨어야 함). 반대쪽 문은 잠글 수 있다
{ const s = mk('L', 3); s.mon.attackAt = 105; const r = lockDoor(s, 'L'); assert.equal(r.ok, false); assert(r.msg); assert.equal(lockedSide(s), null); assert.equal(lockCooldownLeft(s), 0); assert.equal(lockDoor(s, 'R').ok, true); }
  { const s = mk('L', 3); s.mon.attackAt = 105; lockDoor(s, 'L'); run(s, 7); assert.notEqual(s.mon.pos, 0, '문 앞 괴물은 잠금으로 못 막음'); }
  // 잠금이 풀린 뒤에는 막지 못하고, 재사용 대기 중엔 다시 못 잠근다
  { const s = mk('L', 2); s.mon.moveAt = 100 + CFG.LOCK.SECONDS + 1; lockDoor(s, 'L'); run(s, CFG.LOCK.SECONDS + 2); assert.equal(s.mon.pos, 3, '잠금 시간이 지나면 못 막음');
    assert.equal(lockDoor(s, 'R').ok, false); assert(lockCooldownLeft(s) > 0); }
  assert(CFG.LOCK.COOLDOWN > CFG.LOCK.SECONDS, '잠금 대기 > 잠금 시간');
  console.log('문 잠그기 검사 통과');
}

// ── 뉴스 문구: 가짜 제보 뒤에는 '제보가 빗나갔다'는 문구, 한 밤에 같은 제보는 다시 나오지 않게(종목별 문구가 남아 있는 한)
{
  const { buildNews } = await import('./events.js');
  const { NEWS_POOL } = await import('./config.js');
  const fakeTxt = new Set(), realTxt = new Set();
  for (const p of Object.values(NEWS_POOL)) for (const e of p) for (const d of ['up', 'down']) { assert.equal(e[d].length, 3, '문구 3개'); fakeTxt.add(e[d][2]); realTxt.add(e[d][1]); }
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let fakes = 0, dupNights = 0;
  for (let i = 0; i < 300; i++) {
    const ns = buildNews(rnd), hint = {}, seen = new Set(); let dup = false;
    for (const n of ns) {
      if (n.tag === 'hint') { hint[n.pair] = n; if (seen.has(n.text)) dup = true; seen.add(n.text); }
      if (n.tag !== 'news' || !n.pair) continue;
      const h = hint[n.pair], fake = h && Math.sign(n.shock[1]) !== h.dir;
      if (fake) { fakes++; assert(fakeTxt.has(n.text), '가짜 제보 뒤 뉴스는 빗나감 문구: ' + n.text); }
      else assert(realTxt.has(n.text), '진짜 뉴스 문구: ' + n.text);
    }
    if (dup) dupNights++;
  }
  assert(fakes > 100, '가짜 제보 표본');
  console.log(`뉴스 문구 검사 통과 (300판 가짜 제보 ${fakes}건, 같은 제보가 다시 나온 밤 ${dupNights}판)`);
}
{ // 정적: 진짜는 숨을 수 있게 된 순간부터 문이 열릴 때까지, 가짜는 노크가 멈춘 뒤 사라질 때까지. 문고리 소리는 그보다 늦고, 그 뒤에도 숨을 시간이 남는다
  let real = 0, fake = 0, minLeft = 99;
  for (let n = 0; n < 60; n++) {
    const s = createState(rnd, 1 + (n % 5)); let heardAt = null, was = false;
    while (!s.ending) {
      s.crouch = s.mon.inside; if (s.mon.rattled && !s.hiding && s.elapsedTime >= handleAt(s)) startHide(s);   // 문고리 소리를 듣고서야 숨는다
      advance(s, 0.05, rnd); const m = s.mon, h = hushed(s);
      assert(!(h && beforeHush(s, 1.3)), '정적과 마지막 노크가 겹치지 않는다');
      if (m.fakeSide) assert.equal(h, s.elapsedTime >= m.fakeKnockEnd);
      else assert.equal(h, m.pos === 3 && m.rattled && !m.inside && !m.burstAt && !m.hunting);
      if (h && !was) { if (m.fakeSide) fake++; else { real++; const quiet = handleAt(s) - s.elapsedTime; minLeft = Math.min(minLeft, m.attackAt - handleAt(s)); assert(quiet > 0.4 && quiet < 1.5, '정적 길이 ' + quiet); } }
      was = h;
    }
    assert.notEqual(s.ending, 'BAD', '문고리 소리를 듣고 숨으면 산다');
  }
  assert(real > 50 && fake > 10 && minLeft > 1.5);
  console.log(`정적 검사 통과 (진짜 ${real}회, 가짜 ${fake}회, 문고리 소리 뒤 남는 시간 최소 ${minLeft.toFixed(2)}초)`);
}
{ // 움직임(motion.js): 칸이 바뀌는 순간 자리가 튀지 않고, 문 앞에는 정해 준 시간(by) 안에 닿고, 딛은 발은 바닥에 붙어 있고, 방망이는 소리가 나는 순간(HITS)에 내려온다
  const dt = 1 / 60; let walks = 0, fast = 0, slip = 0, jump = 0, doors = 0, gap = 9;
  const watch = (name, scene, sec) => { // scene(T): 그 시각의 장면. 없으면 안 보이는 중
    const rig = createRig(), mo = new Motion(rig), foot = {}, p = rig.group.position, v = p.clone(), tip = []; let was = null, sum = 0;
    for (let i = 0; i * dt < sec; i++) {
      const T = i * dt, m = scene(T); if (!m) { was = null; foot[1] = foot[-1] = null; continue; }
      mo.play(name, m.act, T, dt, m.o || {}, !was); rig.group.updateMatrixWorld(true);
      for (const b of rig.bones) assert(Number.isFinite(b.position.y + b.quaternion.x), name + ': 뼈가 깨졌다');
      if (was) fast = Math.max(fast, Math.hypot(p.x - was[0], p.z - was[1]) / dt); was = [p.x, p.z];
      for (const f of mo.feet) { rig.foot[f.s].localToWorld(v.set(0, -0.09, 0.13)); if (f.k >= 1 && foot[f.s]) sum += Math.hypot(v.x - foot[f.s][0], v.z - foot[f.s][1]); foot[f.s] = f.k >= 1 ? [v.x, v.z] : null; }
      tip.push(rig.hand[1].localToWorld(v.set(0, -1.1, 0)).y);
    }
    slip = Math.max(slip, sum); return (T) => tip[Math.round(T / dt)];
  };
  for (let n = 0; n < 80; n++) {
    const map = n % 2 ? 'real' : 'tv', side = n % 4 < 2 ? 'L' : 'R', h = new Hall(side), act = ACTS.hall(h, map), plan = [], wait = () => 0.4 + rnd() * 4; let T = 0.5, seen = false, inside = false; h.move(0, 0);
    // 옆 철문: 안쪽 벽(사무실 쪽)에만 있다. 몸은 열린 문으로만 벽을 넘고, 문짝에 부딪히지 않고, 문 너머에서 나타나고 사라진다(office.js 옆 철문·aimCctv와 짝)
    const gates = (t) => {
      const on = !h.over(map, t), p = on && h.at(map, t), x = on && (Math.abs(p.x) - Math.abs(DOOR_X[side])), k = on ? GATE.z.findIndex((z) => Math.abs(p.z - z) < 0.2) : -1;
      if (on !== seen) { if (on) assert(x < GATE.wall - 0.6, side + ': 괴물이 문 너머가 아닌 곳에서 나타난다 ' + x); else assert(inside, side + ': 괴물이 문으로 들어가지 않고 사라진다'); seen = on; }
      if (!on) return; assert(x < 0.35, side + ': 괴물이 바깥쪽 벽으로 간다 ' + x); const was = inside; inside = x < GATE.wall; if (was !== inside && t > 0.52) doors++;
      if (x < GATE.wall + 0.25) assert(k >= 0 && (x < GATE.wall - 0.35 || h.door(map, k, t) > 1.2), side + ': 닫힌 문이나 벽을 뚫고 지나간다 ' + [x, p.z, k, k < 0 ? '' : h.door(map, k, t)]);
      if (x > GATE.wall - 0.1) GATE.z.forEach((z, j) => { const a = h.door(map, j, t), hx = GATE.wall + 0.035, hz = z - GATE.w / 2, u = Math.max(0, Math.min(GATE.w, (x - hx) * Math.sin(a) + (p.z - hz) * Math.cos(a))); gap = Math.min(gap, Math.hypot(x - hx - u * Math.sin(a), p.z - hz - u * Math.cos(a))); });
    };
    for (const pos of [1, ...(rnd() < 0.3 ? [] : [2]), ...(rnd() < 0.3 ? [] : [3]), 0]) { plan.push([T, pos, pos === 3 ? 2 + rnd() * 5 : 9]); T += wait(); }
    watch('복도', (t) => {
      while (plan.length && t >= plan[0][0]) {
        const [, pos, by] = plan.shift(), a = h.where(t); h.move(pos, t, false, by); const b = h.where(t); walks++;
        if (a && b) jump = Math.max(jump, Math.hypot(a[map][0] - b[map][0], a[map][1] - b[map][1]));
        if (pos === 3) assert(h.left(map, t) <= by + 1e-9 && Math.abs(h.at(map, t + by).z - HALL_Z[map][2]) < 0.01, '문 앞에 늦게 닿는다');
      }
      gates(t); return h.over(map, t) ? null : { act, o: { bow: -1 } };
    }, T + 6);
    assert(!seen && GATE.z.every((z, k) => Math.abs(h.door(map, k, T + 6) - GATE.idle[k]) < 1e-6), side + ': 지나간 문이 닫히지 않는다');
  }
  assert(jump < 0.02, '칸이 바뀔 때 자리가 튄다 ' + jump);
  assert(doors > 140 && gap > 0.3, '괴물과 문짝이 부딪힌다 ' + [doors, gap]);
  for (const side of ['L', 'R']) { // 안 보이는 동안(신호 끊김, 다른 화면)에는 문도 움직이지 않는다: 열린 문이 괴물의 자리를 알려 주지 않게
    const h = new Hall(side); h.move(0, 0); h.move(1, 1); assert(h.door('tv', 1, 1.8) > 1); h.move(2, 1.8, true); for (const map of ['tv', 'real']) for (let k = 0; k < 3; k++) assert.equal(h.door(map, k, 1.81), GATE.idle[k]);
    h.move(0, 5, true); assert(h.gone(5) && h.door('tv', 1, 5.1) === GATE.idle[1]);
  }
  for (const side of ['L', 'R']) for (const [name, act, sec, t0] of [['charge', ACTS.charge(side), 4.4, CFG.MON.BURST], ['lockerJump', ACTS.lockerJump(side === 'L' ? Math.PI / 2 : -Math.PI / 2), 3.5, 0], ['pass', ACTS.pass(side), 9], ['gaze', ACTS.gaze(side, { at: 2, end: 4.4 }), 7], ['gaze', ACTS.gaze(side, { at: 2, end: 6.2 }), 9], ['hunt', ACTS.hunt(side), CFG.MON.HUNT], ['visit', ACTS.visit(), VISIT.END]]) {
    const o = {}, tip = watch(name, (t) => { if (t0 !== undefined) o.jumpT = t - t0; return { act, o }; }, sec);
    if (t0 !== undefined) for (const at of HITS) assert(tip(t0 + at - 0.2) - tip(t0 + at + 0.05) > 0.8, name + ': 맞는 순간과 방망이가 어긋난다 ' + at);
  }
  assert(fast < 9, '한순간에 너무 멀리 간다 ' + fast); assert(slip < 0.2, '딛은 발이 미끄러진다 ' + slip);
  console.log(`움직임 검사 통과 (복도 이동 ${walks}번, 가장 빠를 때 ${fast.toFixed(1)}m/s, 칸이 바뀔 때 어긋남 ${(jump * 100).toFixed(1)}cm, 한 장면에서 딛은 발이 밀린 거리 최대 ${(slip * 100).toFixed(0)}cm, 옆 철문으로 드나듦 ${doors}번, 몸 한가운데와 문짝 사이 최소 ${(gap * 100).toFixed(0)}cm)`);
}
{ // 타이틀의 방문(motion.js VISIT): 괴물은 복도에 선 채 고개만 내밀고 문짝에 부딪히지 않는다. 가만히 서서 흔들리는 박자가 언제 시작하든, 쳐다보는 동안에는 두 눈이 다 보이고 문이 여닫히는 동안에는 안 보인다
  const act = ACTS.visit(), dt = 1 / 60, { door, look, EYE } = VISIT; let gap = 9, eye = 9;
  for (let n = 0; n < 24; n++) {
    const rig = createRig(), mo = new Motion(rig), p = rig.group.position, v = p.clone(); mo.clock = n * 1.7;
    for (let i = 0; i * dt < VISIT.LEAD + VISIT.END; i++) {
      const t = i * dt - VISIT.LEAD, a = door(t); mo.play('visit', act, t, dt, {}, !i); rig.group.updateMatrixWorld(true);
      const u = Math.max(0, Math.min(0.8, (3.4 - p.x) * Math.cos(a) + (-4 - p.z) * Math.sin(a))); gap = Math.min(gap, Math.hypot(3.4 - u * Math.cos(a) - p.x, -4 - u * Math.sin(a) - p.z));   // 문짝: 경첩 (3.4, -4), 너비 0.8, 복도 쪽으로 열린다(office.js pivot)
      const eyes = [-1, 1].map((s) => { rig.head.localToWorld(v.set(s * 0.105, 1.855 - HIP, 0.22)); return v.x - (EYE[0] + (2.6 - EYE[0]) * (EYE[1] - v.z) / (EYE[1] + 3.93)); });   // 왼쪽 문틀(2.6, -3.93)을 스치는 시선에서 눈까지(m). 양수면 타이틀 카메라에서 보인다
      assert(p.z < -4.6 && Math.abs(p.x - DOOR_X.R) < 0.3, '타이틀의 괴물이 복도를 벗어난다 ' + [t, p.x, p.z]);
      if (t > 5.4 && t < 7) eye = Math.min(eye, ...eyes); else if (t < 3.3 || t > 8) assert(Math.max(...eyes) < 0, '문이 여닫히는 동안 괴물이 보인다 ' + t);
    }
  }
  assert(gap > 0.4, '타이틀의 괴물이 문짝에 부딪힌다 ' + gap); assert(eye > 0.04, '쳐다보는 눈이 문틀에 가린다 ' + eye);
  assert(door(0.8) === 0 && door(3.6) > 1.4 && door(VISIT.CLOSE) > 1.4 && door(VISIT.SHUT) === 0 && look(0) === 0 && look(VISIT.END) === 0, '방문의 시각이 어긋난다');   // 문고리가 돌고 나서 열리고, '쿵' 하는 순간(SHUT)에 닫히고, 끝나면 카메라도 제자리다
  console.log(`타이틀 방문 검사 통과 (몸과 문짝 사이 최소 ${(gap * 100).toFixed(0)}cm, 쳐다보는 두 눈은 문틀에서 최소 ${(eye * 100).toFixed(0)}cm 밖)`);
}

{ // 한밤중의 전화: 하룻밤에 한두 번. 문 앞에 누가 있는 동안에는 울리지도 통화하지도 않고(진짜·가짜 똑같이), 한 약속은 그대로 지킨다
  const P = CFG.PHONE; let rings = 0, cut = { real: 0, fake: 0 }, missed = 0, nights = 0, truth = 0; const offers = {};
  for (let n = 0; n < 1200; n++) {
    const s = createState(rnd, 1 + n % 5, {}, { heard: n % 2 ? [] : Object.keys(P.FROM) }), policy = n % 3; let count = 0, tip = null, cam = null;   // policy: 0 안 받는다 · 1 받고 받아들인다 · 2 받고 끊는다
    for (let i = 0; i < 1500 && !s.ending; i++) {
      autoHide(s);
      const p = s.phone;
      if (p.phase === 'ring' && policy) { assert(answerPhone(s, rnd)); assert(!answerPhone(s, rnd)); offers[p.offer] = (offers[p.offer] || 0) + 1; assert(p.offer === 'breath' || (p.offer === 'gone' ? s.stage === CFG.STAGE.COUNT : s.stage >= P.FROM[p.offer]), p.offer + ' 제안이 나오면 안 되는 단계'); assert(p.offer !== 'pawn' || s.stage < CFG.STAGE.COUNT, '내일이 없는데 내일 밤을 담보로 잡는다'); }
      else if (p.phase === 'call' && policy === 2) { const was = () => JSON.stringify([s.market.cash, { ...p, phase: null }]), c = was(); assert(hangUp(s)); assert.equal(was(), c, '끊으면 아무 일도 없어야 한다'); }
      else if (p.phase === 'call' && (p.offer === 'breath' || p.offer === 'gone')) assert.equal(takeOffer(s, rnd), null);
      else if (p.phase === 'call') { const c = s.market.cash, r = takeOffer(s, rnd);
        if (r.offer === 'news') { tip = r; assert(isDark(s) && r.at >= s.elapsedTime + P.LEAD, '듣고 주문할 시간이 없다'); }
        if (r.offer === 'loan') assert(s.market.cash === c + P.LOAN && p.debt === P.REPAY && s.elapsedTime < P.DUE);
        if (r.offer === 'cctv') { cam = r.side; assert(p.safe && (cam === 'L' || cam === 'R')); } }
      const ev = advance(s, 0.25, rnd), door = s.mon.pos >= 3 || !!s.mon.fakeSide;
      assert(!(door && s.phone.phase), '노크나 문고리 소리가 나는데 전화가 살아 있다');
      for (const e of ev) {
        if (e.type === 'phoneRing') { rings++; count++; assert(s.mon.pos === 0 && !s.hiding); }
        if (e.type === 'phoneEnd' && e.why === 'cut') { cut[s.mon.fakeSide ? 'fake' : 'real']++; assert(!(s.phone.lureUntil > s.elapsedTime), '노크에 끊긴 전화는 안 받은 것이 아니다'); }
        if (e.type === 'phoneEnd' && e.why === 'missed') { missed++; assert(s.phone.lureUntil > s.elapsedTime); }
        if (e.type === 'news' && tip && e.item.shock && e.item.t === tip.at) { assert(e.item.shock[0] === tip.sym && e.item.shock[1] > 0 === tip.up, '알려 준 뉴스가 틀렸다'); truth++; tip = null; }
        if (e.type === 'steal') assert.equal(!!e.kept, s.phone.safe); if (e.type === 'steal' && e.kept) assert.equal(e.amount, 0);
      }
    }
    assert(count <= 2); if (count) nights++; assert.notEqual(s.ending, 'BAD', '신호에 맞춰 숨고 들여다볼 때 숙였는데 죽었다(전화 때문에 피할 수 없는 죽음이 생겼다)');
  }
  assert(nights > 1000, '전화가 오지 않는 밤이 많다 ' + nights); assert(cut.real && cut.fake && missed && truth > 20); for (const k of [...Object.keys(P.FROM), 'breath', 'gone']) assert(offers[k] > (k === 'gone' ? 2 : 10), k + ' 제안이 나오지 않는다 ' + offers[k]);
  // 빚: 05:30에 갚고, 모자라면 남은 빚은 판 돈에서 갚는다. 주식으로 바꿔 두어도 06:00 판정 전에 모두 가져간다
  for (const hold of [false, true]) {
    const s = createState(rnd), still = () => 0.999; s.phone = { ...s.phone, at: [], debt: P.REPAY }; s.news = []; s.elapsedTime = P.DUE - 1; s.nextTick = s.nextMonTick = 400; const m = s.market;
    if (hold) { buy(m, 'ORION', maxBuy(m, 'ORION')); }
    const c = m.cash; advance(s, 0.5, still); assert.equal(m.cash, c, '05:30 전에는 가져가지 않는다');
    const ev = advance(s, 1, still).filter((e) => e.type === 'debt'); assert.equal(m.cash, Math.max(0, c - P.REPAY)); assert.equal(s.phone.debt, P.REPAY - (c - m.cash)); assert(!hold || s.phone.debt > 0);
    if (hold) { sellAll(m); const c2 = m.cash; advance(s, 60, still); assert.equal(s.phone.debt, 0); assert(s.ending && m.cash < c2 - P.REPAY / 2, '마감 직전에 팔아도 빚은 갚는다'); } else assert(ev.length === 1 && ev[0].left === 0);
  }
  // 제안마다 말한 그대로 지키는가. deal: 100초에 그 제안을 받아들인 밤 · play: 신호에 맞춰 숨으며(hide) 진행하고 일어난 일을 [시각, 이벤트]로 돌려준다
  const deal = (offer, stage = 2) => { const s = createState(rnd, stage); s.news = []; s.metDoor = true; s.elapsedTime = 100; s.nextTick = 999; s.nextMonTick = 101; s.phone = { ...s.phone, at: [], phase: 'call', offer, until: 114 }; const c = s.market.cash; takeOffer(s, rnd); return { s, got: s.market.cash - c }; };
  const play = (s, { until = 999, hide = true, stop = () => false, each = () => {} } = {}) => { const out = []; while (!s.ending && s.elapsedTime < until) { if (hide) autoHide(s); each(s); const ev = advance(s, 0.25, rnd); for (const e of ev) out.push([s.elapsedTime, e]); if (ev.some(stop)) break; } return out; };
  const at = (log, type) => log.find(([, e]) => e.type === type), paid = (log, k) => log.filter(([, e]) => e.type === 'phonePay' && e.offer === k).length;
  for (let i = 0; i < 300; i++) {
    { // 내기: 숨을 수 있게 되면 곧장 오고, 되돌아가지도 가짜 노크를 섞지도 않는다. 문을 잠가 돌려보내도 다시 온다. 뒤지고 나가면 돈을 준다
      const { s, got } = deal('bet', 2 + i % 4), ready = i % 3 ? 100 : 108, lock = i % 2; s.hideCooldownUntil = ready; assert.equal(got, 0);
      const log = play(s, { stop: (e) => e.type === 'phonePay', each: () => { if (lock && !lockedSide(s) && s.mon.pos === 2) lockDoor(s, s.mon.side); } }), come = at(log, 'monMove'), door = log.find(([, e]) => e.type === 'monMove' && e.pos === 3);
      assert(come[0] >= ready && come[0] <= ready + 1.25, '보낸 것이 바로 오지 않는다 ' + come[0]); assert(!at(log, 'fakeKnock')); for (const [t, e] of log) if (e.type === 'monLeave' && t < door[0]) assert(at(log, 'lockRepel'), '보낸 것이 저 혼자 되돌아갔다');
      const steal = at(log, 'steal')[1]; assert(paid(log, 'bet') === 1 && !s.phone.bet && !s.phone.sent && s.market.cash === CFG.START_CASH - steal.amount + P.BET, '내기 돈이 틀리다');
    }
    { // 침묵: 지키면 돈, 어기면 돈은 없고 그것이 온다
      const { s, got } = deal('mute'); assert.equal(got, 0); const log = play(s, { until: 170 }); assert(paid(log, 'mute') === 1 && at(log, 'phonePay')[0] >= 100 + P.MUTE && at(log, 'phonePay')[0] < 100 + P.MUTE + 0.5); assert(!breakMute(s));
      const b = deal('mute').s; play(b, { until: 120 + rnd() * 30 }); b.mon.cooldownUntil = 0; const t0 = b.elapsedTime; assert(breakMute(b) && !breakMute(b)); const lb = play(b, { until: t0 + 45, stop: (e) => e.type === 'monMove' && e.pos === 3 }); assert(b.mon.pos === 3, '약속을 어겼는데 오지 않는다'); assert.equal(paid([...lb, ...play(b)], 'mute'), 0);
    }
    { // 사물함: 1단계의 첫 방문부터 들어올 때마다 들여다본다
      const { s, got } = deal('warp', 1); assert.equal(got, P.WARP); for (const [, e] of play(s)) if (e.type === 'monEnter') assert(e.peek, '휜 사물함을 들여다보지 않았다'); assert.notEqual(s.ending, 'BAD');
    }
    { // 옆 사무실: 딱 한 번 문 앞까지 오지 않고, 그 뒤로 빨라진다. 잠긴 문이 먼저다(약속은 그대로 남는다)
      const { s } = deal('next', 3), log = play(s), k = log.findIndex(([, e]) => e.type === 'neighbor'); assert(log.filter(([, e]) => e.type === 'neighbor').length === (k < 0 ? 0 : 1)); assert(!log.slice(0, k < 0 ? 999 : k).some(([, e]) => e.type === 'monMove' && e.pos === 3), '옆 사무실로 가기 전에 문 앞에 왔다'); assert.equal(s.phone.fast, k >= 0);
      const b = deal('next', 3).s; b.mon = { ...b.mon, side: 'L', pos: 2, moveAt: 100.1 }; lockDoor(b, 'L'); while (b.mon.pos === 2 && b.elapsedTime < 101) for (const e of advance(b, 0.25, () => 0.99)) assert.notEqual(e.type, 'neighbor'); assert(b.mon.pos === 0 && b.phone.skip);
      const gap = (fast) => { const c = deal('next', 3).s; Object.assign(c.phone, { skip: false, fast }); c.mon = { ...c.mon, side: 'L', pos: 1, moveAt: 100 }; advance(c, 0.01, () => 0.9); return c.mon.moveAt - c.elapsedTime; }; assert(Math.abs(gap(true) / gap(false) - P.FAST) < 0.01);
    // 벽 너머 비명이 나는 동안에는 노크도 발소리도 없다: 사냥 모드의 마지막 단계에서, 나올 수 있으면 무조건 나오는 난수로도
    const h = deal('next', 5).s; h.hunt = true; h.mon = { ...h.mon, side: 'L', pos: 2, moveAt: 100.1 }; let went = 0, back = 0; while (!back && h.elapsedTime < 130) for (const e of advance(h, 0.1, () => (went ? 0 : 0.99))) { if (e.type === 'neighbor') went = h.elapsedTime; else if (went && !back && (e.type === 'fakeKnock' || e.type === 'monMove')) back = h.elapsedTime; } assert(went && back >= went + P.NEXT_GAP - 0.01 && back < went + P.NEXT_GAP + 3, `벽 너머 비명과 노크가 겹친다 ${went} → ${back}`);
    }
    { // 47번: 숨지 못한 첫 번째는 그냥 돌아가고 돈을 돌려준다. 두 번째는 없고, 노크 중에 숨어 들킨 것은 봐주지 않는다
      const { s, got } = deal('kind', 1 + i % 5); assert.equal(got, -P.KIND); const c = s.market.cash, log = play(s, { hide: false, stop: (e) => e.type === 'spared' }); if (at(log, 'spared')) { assert(s.market.cash === c + P.KIND && !s.phone.pal && s.ending !== 'BAD' && s.mon.pos === 0); const l2 = play(s, { hide: false }); assert(!at(l2, 'spared') && (s.ending === 'BAD' || !l2.some(([t, e]) => e.type === 'doorBurst' && t < CFG.GAME_SECONDS - CFG.MON.BURST))); }
      const b = deal('kind').s; play(b, { hide: false, stop: (e) => e.type === 'monMove' && e.pos === 3 }); if (b.mon.pos === 3 && b.elapsedTime < CFG.GAME_SECONDS - 5) { startHide(b); play(b, { hide: false }); assert.equal(b.ending, 'BAD'); }
    }
  }
  { // 시계와 담보: 지금 받는 돈, 그리고 다음 밤은 그만큼 적게 시작한다(다시 도전해도 같고, 겹쳐 쌓이지 않는다)
    const { s, got } = deal('clock'); assert(got === P.CLOCK && s.phone.noClock); const a = deal('pawn'); assert.equal(a.got, P.PAWN); assert.equal(a.s.market.cash, CFG.START_CASH + P.PAWN);
    const b = createState(rnd, 3, { cash: 1 }, { owe: a.s.phone.pawn }); assert.equal(b.market.cash, CFG.START_CASH + CFG.REWARD.PERKS.cash.cash - P.PAWN_BACK); assert(b.market.start === b.market.cash && b.owe === P.PAWN_BACK && b.phone.pawn === 0);
  }
  for (const k of Object.keys(P.FROM)) { // 아직 못 들은 제안부터 한다
    let n = 0; for (let i = 0; i < 40; i++) { const s = createState(rnd, 2, {}, { heard: Object.keys(P.FROM).filter((x) => x !== k) }); s.elapsedTime = 60; s.phone.phase = 'ring'; assert(answerPhone(s, rnd)); assert(s.phone.offer === k || s.phone.offer === 'breath', '새 제안이 있는데 들은 제안을 또 한다'); if (s.phone.offer === k) { n++; assert.equal(s.heard.length, Object.keys(P.FROM).length); } } assert(n > 10);
  }
  { // 06:00에 갚으러 오는 47번: 그 밤에 빌려준 돈이 남아 있고, 꼭 그 돈만큼까지만 모자랄 때. 이미 갚았거나, 빌려준 적이 없거나, 1원이라도 더 모자라면 오지 않는다
    const G = CFG.GOAL_CASH, dawn = ({ gap = 1, stage = 1, set = {}, mon = {}, debt = 0 }) => { const s = deal('kind', stage).s; s.mon = { ...s.mon, cooldownUntil: 999, ...mon }; s.elapsedTime = CFG.GAME_SECONDS - 0.5; s.nextMonTick = 999; Object.assign(s.phone, { debt }, set); s.market.cash = G - gap + debt; const ev = [...advance(s, 0.25, rnd), ...advance(s, 0.5, rnd)]; return { s, paid: ev.filter((e) => e.type === 'repaid').length }; };
    for (const gap of [1, 5000, P.KIND]) { const { s, paid } = dawn({ gap }); assert(paid === 1 && s.ending === 'CLEAR' && s.market.cash === G - gap + P.KIND && s.phone.repaid && !s.phone.pal, '모자란 만큼을 갚으러 오지 않았다 ' + gap); assert.equal(rewardPicks(s.market.cash), 0); assert.equal(causeOf(s), null); }
    assert.equal(dawn({ gap: 10, stage: CFG.STAGE.COUNT }).s.ending, 'GOOD'); assert.equal(dawn({ gap: P.KIND, debt: P.REPAY }).paid, 1, '빚을 갚은 뒤에 재야 한다');
    for (const [why, o] of [['1원 더 모자람', { gap: P.KIND + 1 }], ['빌려준 적 없음', { set: { pal: false } }]]) { const { s, paid } = dawn(o); assert(!paid && s.ending === 'NORMAL' && !s.phone.repaid && causeOf(s) === 'short', why); }
    { const { s, paid } = dawn({ gap: 0 }); assert(!paid && s.ending === 'CLEAR' && s.phone.pal, '모자라지 않은데 갚았다'); }
    { const { s, paid } = dawn({ mon: { side: 'L', pos: 3, burstAt: CFG.GAME_SECONDS - 0.3 } }); assert(!paid && s.ending === 'BAD', '죽은 사람에게 갚았다'); }
  }
  { // 왜 죽었나: 엔딩 화면과 조간, 다음 밤의 기록이 같은 답을 쓴다
    const die = (f) => { const s = createState(rnd); s.news = []; s.nextMonTick = 9999; s.phone.at = []; s.elapsedTime = 100; s.nextTick = 9999; s.mon = { ...s.mon, side: 'L', pos: 3, attackAt: 110 }; let i = 0; while (!s.ending && i++ < 200) { f(s, i); advance(s, 0.25, rnd); } return causeOf(s); };
    assert.equal(die(() => {}), 'late'); assert.equal(die((s, i) => { if (i === 1) startHide(s); }), 'early'); assert.equal(die((s, i) => { if (i === 1) s.hideCooldownUntil = 111; }), 'again'); assert.equal(die((s, i) => { if (i === 1) s.market.cash = 0; }), 'doomed');
    assert.equal(die((s) => { s.phone.warp = true; if (s.mon.rattled && !s.hiding) startHide(s); }), 'peek');
  }
  console.log('제안 검사 통과 (내기·시계·침묵·사물함·담보·옆 사무실·47번을 말한 그대로 지킨다. 47번은 06:00에 꼭 그만큼 모자랄 때도 갚는다)');
  console.log(`전화 검사 통과 (1200밤 벨 ${rings}번, 노크에 끊김 진짜 ${cut.real}·가짜 ${cut.fake}, 안 받음 ${missed}, 뉴스 약속 ${truth}번 모두 맞음, 제안 ${JSON.stringify(offers)})`);
}
{ // 블랙마켓 조간: 어떤 밤이든 빈칸 없이 기사가 되고, 남에게 보내는 그림이므로 뒤 단계에서야 드러나는 것은 적히지 않는다
  assert.equal(won(86_406), '86,406원'); assert.equal(won(8_129_999), '812만 원'); assert.equal(won(8_120_001, Math.ceil), '813만 원');
  const G = CFG.GOAL_CASH, day = new Date(2027, 0, 3), news = ({ end, stage = 1, at = 360, cash = 1e7, door = 3, mon = {}, phone = {}, cool = 0, stock = 0 }) => {
    const s = createState(rnd, stage); Object.assign(s, { ending: end, elapsedTime: at, hideCooldownUntil: cool, rec: { door, line: [1000, 1200] } }); Object.assign(s.mon, { side: 'L', burstAt: at }, mon); Object.assign(s.phone, phone); s.market.cash = cash; if (stock) Object.assign(s.market.holdings.ORION, { qty: stock, cost: stock * s.market.prices.ORION });
    const st = story(s, 12, day), all = [st.date, st.night, ...st.head, ...st.sub, ...st.lead, st.stamp, st.ad, st.cap].join(' / ');
    assert(st.head.length === 2 && st.sub.length === 2 && st.lead.length > 0 && [...st.head, ...st.sub].every(Boolean), '빈 제목 ' + all); assert(!/[{}]|undefined|NaN|null|-\d/.test(all), '채우지 못한 칸 ' + all); assert(!/48번|마흔여덟|나뭇결|다음 트레이더의 문/.test(all), '비밀이 샜다 ' + all); assert.equal(st.date, '2027년 1월 3일 일요일');
    return { st, all };
  };
  const causes = [{ mon: {} }, { mon: { lockerBurst: true } }, { cool: 400 }, { mon: { spotted: true } }, { mon: { doomed: true }, cash: 0 }].map((o) => news({ end: 'BAD', at: 192, ...o }).st.sub[1]); assert.equal(new Set(causes).size, 5, '죽은 까닭마다 글이 달라야 한다');
  assert.match(news({ end: 'BAD', at: 192 }).st.head[1], /^새벽 3시 12분 실종$/); assert.match(news({ end: 'BAD', at: 351 }).st.head[1], /^퇴근 9분 전 실종$/); assert.match(news({ end: 'BAD', at: 300, cash: G + 1 }).st.sub[0], /이미 채운 뒤/); assert(!/노크는 0번/.test(news({ end: 'BAD', at: 60, door: 0 }).all));
  assert.match(news({ end: 'NORMAL', cash: G - 5000 }).st.head[0], /^5,000원 모자라$/); assert.match(news({ end: 'NORMAL', cash: G - 5000, stock: 100 }).st.sub[1], /팔지 않은 주식/); assert.match(news({ end: 'CLEAR', cash: G, door: 0 }).st.sub[1], /노크 한 번 없어/);
  { const { st } = news({ end: 'GOOD', stage: 5, cash: G }); assert.equal(st.photo.pos, 0, '탈출한 아침의 복도는 비어 있다'); } { const { st, all } = news({ end: 'CLEAR', cash: G - 5000 + CFG.PHONE.KIND, phone: { repaid: true } }); assert(/마감 직전 5,000원 모자라/.test(all) && /47번/.test(all) && st.stamp === '퇴근 확인'); }
  assert.equal(news({ end: 'BAD', at: 192, phone: { camOff: 'L' } }).st.photo, null, '꺼진 카메라가 사진을 찍었다'); assert(news({ end: 'BAD', at: 192, phone: { camOff: 'R' } }).st.photo);
  console.log('조간 검사 통과 (죽은 까닭 다섯, 돈이 모자란 밤, 깬 밤, 탈출, 47번이 갚은 밤, 꺼진 카메라)');
}
