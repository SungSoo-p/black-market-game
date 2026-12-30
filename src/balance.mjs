// node src/balance.mjs [판수] [반응확률] [스테이지] [전화: miss|hang|take|제안 이름(news, loan, cctv, bet, clock, mute, warp, pawn, next, kind)]  — 숏 포함 밸런스 시뮬레이션 (시드별로 완주해 엔딩 비율을 낸다)
import { createState, advance, startHide, answerPhone, takeOffer, hangUp } from './events.js';
import { buy, sell, shortOpen, shortCover, sellAll, totalAssets, maxBuy, maxShort, maxLevOf } from './market.js';
import { CFG } from './config.js';

const N = Number(process.argv[2] || 300);
const REACT = Number(process.argv[3] || 1); // 문 앞 도착 후 매초 은신을 알아채는 확률 (1=완벽, 0.25≈평균 4초 지연)
const STAGE = Number(process.argv[4] || 1); // 스테이지(1~5): 괴물 난이도 배수. CLEAR(다음 스테이지)는 GOOD으로 센다
const PHONE = process.argv[5] || 'hang'; // 전화: miss(안 받는다) · hang(받고 끊는다) · take(모두 받아들인다) · 제안 이름(그것만 받아들인다)
const phone = (s, rnd) => { if (PHONE !== 'miss' && answerPhone(s, rnd) && s.phone.offer !== 'breath' && s.phone.offer !== 'gone') { if (PHONE === 'take' || PHONE === s.phone.offer) takeOffer(s, rnd); else hangUp(s); } };
if (CFG.PHONE.FROM[PHONE]) for (const k in CFG.PHONE.FROM) CFG.PHONE.FROM[k] = k === PHONE ? 1 : 9;   // 제안 하나만 재는 중이면 그 전화만 온다
const react = (s, rnd) => { phone(s, rnd); s.crouch = s.mon.inside; /* 들어와 있는 동안 숙인다 */ if (s.mon.pos >= 3 && s.mon.rattled && !s.hiding && rnd() < REACT) startHide(s); }; // 손잡이가 돌아가는 신호 뒤에 숨는다
const mkRnd = (seed) => { let x = seed % 2147483647 || 1; return () => (x = (x * 16807) % 2147483647) / 2147483647; };

// 판마다 뉴스가 다르므로, 그 판의 제보 → 뉴스 짝으로 일정표를 만든다: {open:제보 시각, close:뉴스 시각+지속(헛소문이면 15초 뒤), sym, dir:제보가 암시한 방향}
const plans = new WeakMap();
const planOf = (s) => {
  if (!plans.has(s)) plans.set(s, s.news.filter((n) => n.tag === 'hint' && n.pair).map((h) => {
    const n = s.news.find((x) => x.tag === 'news' && x.pair === h.pair);
    return { open: h.t, close: n ? n.t + n.shock[2] + 1 : h.t + 15, sym: h.sym, dir: h.dir };
  }));
  return plans.get(s);
};

function bot(name, { shorts, syms, allIn = 1, tungOk = true, wrong = 0, lev = 1 }) {
  const flip = new Map();
  return { name, act(s, t, rnd) {
    const m = s.market;
    react(s, rnd); if (s.phone.mute) return;   // 침묵: 약속을 지킨다. 그동안 팔 때가 지난 것은 끝나자마자 판다
    for (const p of planOf(s)) {
      if (!syms.includes(p.sym) || (!tungOk && p.sym === 'TUNG')) continue;
      const h = m.holdings[p.sym];
      if (t === p.open && m.listed[p.sym]) {
        const dir = p.dir * (rnd() < wrong ? -1 : 1);
        if (dir > 0) { const L = Math.min(lev, maxLevOf(p.sym)); buy(m, p.sym, Math.floor(maxBuy(m, p.sym, L) * allIn), L); }
        else if (shorts) { const L = Math.min(lev, maxLevOf(p.sym)); shortOpen(m, p.sym, Math.floor(maxShort(m, p.sym, L) * allIn), L); }
      }
      if (t >= p.close && !p.done) { p.done = true; if (h.qty) sell(m, p.sym, h.qty); if (h.sq) shortCover(m, p.sym, h.sq); }
    }
    if (t === 352) sellAll(m);
  } };
}
const ALL = ['ORION', 'NEXUS', 'HELIX', 'TUNG'], NORMAL = ['ORION', 'NEXUS'];
const LEV_TESTS = [];
for (const lev of [1, 2, 3, 5, 10]) LEV_TESTS.push(bot(`[완벽힌트] 롱+숏 ${lev}x 일반`, { shorts: true, syms: NORMAL, lev }));
for (const lev of [1, 2, 3, 5, 10]) LEV_TESTS.push(bot(`[오독30%] 롱+숏 ${lev}x 일반`, { shorts: true, syms: NORMAL, lev, wrong: 0.3 }));
for (const lev of [1, 3, 5, 10]) LEV_TESTS.push(bot(`[오독30%] 롱+숏 ${lev}x 전체`, { shorts: true, syms: ALL, lev, wrong: 0.3, allIn: 0.5 }));
const gamble = (lev) => ({ name: `도박꾼 ${lev}x (15초마다 올인)`, act(s, t, rnd) {
  react(s, rnd); if (s.phone.mute) return;
  const m = s.market, syms = ALL.filter((x) => m.listed[x]);
  if (t % 15 === 0) { sellAll(m); const x = syms[Math.floor(rnd() * syms.length)]; { const L = Math.min(lev, maxLevOf(x)); rnd() < 0.5 ? buy(m, x, maxBuy(m, x, L), L) : shortOpen(m, x, maxShort(m, x, L), L); } }
  if (t === 352) sellAll(m);
} });
for (const lev of [1, 3, 10]) LEV_TESTS.push(gamble(lev));
const bots = [
  { name: '현금 보유', act(s, t, rnd) { react(s, rnd); } },
  { name: 'ORION 장기보유', act(s, t, rnd) { react(s, rnd); if (t === 1) buy(s.market, 'ORION', maxBuy(s.market, 'ORION')); if (t === 352) sellAll(s.market); } },
  bot('힌트매매 롱만(일반종목)', { shorts: false, syms: ['ORION', 'NEXUS'] }),
  bot('힌트매매 롱+숏(일반종목)', { shorts: true, syms: ['ORION', 'NEXUS'] }),
  bot('힌트매매 롱만(전체)', { shorts: false, syms: ['ORION', 'NEXUS', 'HELIX', 'TUNG'] }),
  bot('힌트매매 롱+숏(전체)', { shorts: true, syms: ['ORION', 'NEXUS', 'HELIX', 'TUNG'] }),
  bot('오독 30% 롱만(일반종목)', { shorts: false, syms: ['ORION', 'NEXUS'], wrong: 0.3 }),
  bot('오독 30% 롱+숏(일반종목)', { shorts: true, syms: ['ORION', 'NEXUS'], wrong: 0.3 }),
  bot('오독 30% 롱만(전체, 절반)', { shorts: false, syms: ['ORION', 'NEXUS', 'HELIX', 'TUNG'], wrong: 0.3, allIn: 0.5 }),
  bot('오독 30% 롱+숏(전체, 절반)', { shorts: true, syms: ['ORION', 'NEXUS', 'HELIX', 'TUNG'], wrong: 0.3, allIn: 0.5 }),
  bot('숏 전용(전체)', { shorts: true, syms: ['NEXUS', 'HELIX', 'TUNG'], allIn: 1 }),
  ...LEV_TESTS,
  { name: '무작위 매매(롱+숏)', act(s, t, rnd) {
    react(s, rnd); if (s.phone.mute) return;
    const m = s.market, syms = ['ORION', 'NEXUS', 'HELIX', 'TUNG'].filter((x) => m.listed[x]);
    if (t % 15 === 0) { sellAll(m); const x = syms[Math.floor(rnd() * syms.length)]; const q = Math.floor(maxBuy(m, x) * 0.5); rnd() < 0.5 ? buy(m, x, q) : shortOpen(m, x, Math.min(q, maxShort(m, x))); }
    if (t === 352) sellAll(m);
  } },
];

console.log(`판수 ${N} · 목표 ${CFG.GOAL_CASH.toLocaleString()}원 · 은신 반응확률 ${REACT}/초 · 스테이지 ${STAGE} · 전화 ${PHONE}`);
console.log('전략'.padEnd(28), 'GOOD%  NORMAL% BAD%  파산%  평균현금   중앙값    최고      최저');
for (const b of bots) {
  const r = { GOOD: 0, NORMAL: 0, BAD: 0 }, cash = []; let doom = 0;
  for (let seed = 1; seed <= N; seed++) {
    const rnd = mkRnd(seed * 7919), s = createState(rnd, STAGE);
    for (let t = 0; t < 400 && !s.ending; t++) { b.act(s, t, rnd); advance(s, 1, rnd); }
    r[s.ending === 'CLEAR' ? 'GOOD' : s.ending]++; if (s.mon.doomed) doom++; cash.push(Math.round(s.market.cash));
  }
  cash.sort((a, c) => a - c);
  const f = (n) => (n / 1e4).toFixed(0).padStart(6) + '만';
  console.log(b.name.padEnd(26), ...['GOOD', 'NORMAL', 'BAD'].map((k) => (100 * r[k] / N).toFixed(1).padStart(6)), (100 * doom / N).toFixed(1).padStart(6),
    f(cash.reduce((a, c) => a + c, 0) / N), f(cash[N >> 1]), f(cash[N - 1]), f(cash[0]));
}
