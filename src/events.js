// 시간 진행 · 뉴스 · 괴물 · 은신 · 엔딩 판정. 순수 로직(DOM 없음).
import { CFG, STORY, NEWS_POOL, NEWS_GEN } from './config.js';
import { createMarket, tickPrices, addShock, listStock, liquidate, totalAssets, checkLimits } from './market.js';

const H = CFG.HIDE, M = CFG.MON, PE = CFG.PEEK;
const night = (s) => Math.min(1, s.elapsedTime / CFG.GAME_SECONDS); // 0(00:00)~1(06:00)
// 난이도 배수: 스테이지 배수 × (사냥 모드면) 사냥 배수
const stageIdx = (s) => Math.min(CFG.STAGE.COUNT, Math.max(1, s.stage || 1)) - 1;
const mul = (s, k) => CFG.STAGE[k][stageIdx(s)] * (s.hunt ? CFG.HUNT_MODE[k] : 1);

// ── 초과 수익 보상(perks): { 보상키: 단계 } — 이번 도전 내내 유지
const RW = CFG.REWARD, PK = RW.PERKS;
const lv = (s, k) => (s.perks && s.perks[k]) || 0;
export const hideSeconds = (s) => H.SECONDS + lv(s, 'hide') * PK.hide.sec;
export const hideCooldown = (s) => H.COOLDOWN - lv(s, 'cool') * PK.cool.sec;
export const doorCue = (s) => Math.min(M.DOOR_CUE * mul(s, 'CUE') + lv(s, 'cue') * PK.cue.sec, hideSeconds(s) - RW.CUE_MARGIN);
export const stealRate = (s) => CFG.STEAL[stageIdx(s)] * PK.safe.mul ** lv(s, 'safe');
const glitchP = (s) => M.GLITCH_P * PK.cctv.mul ** lv(s, 'cctv');
// 클리어 시 고를 수 있는 보상 개수: 목표 초과 현금 UNIT원마다 1개 (최대 MAX)
export const rewardPicks = (cash) => Math.max(0, Math.min(RW.MAX, Math.floor((cash - CFG.GOAL_CASH) / RW.UNIT)));
export const canPick = (perks, k) => !!PK[k] && ((perks && perks[k]) || 0) < PK[k].max;
export function addPerk(perks, k) { if (!canPick(perks, k)) return false; perks[k] = (perks[k] || 0) + 1; return true; }

// ── 한밤중의 전화(CFG.PHONE): 울림(ring) → 받으면 통화(call) → 받아들이거나 끊는다
// at: 이번 밤에 울릴 시각들 · n: 지금까지 울린 횟수 · until: 울림이나 통화가 끝나는 시각 · offer: 지금 하는 말(config.js CALLS의 키) · used: 이 밤에 이미 나온 제안
// lureUntil: 안 받아서 그것이 더 잘 나타나는 동안 · darkUntil: 불이 꺼진 동안 · debt: 갚을 돈 · safe: 오늘 밤은 돈을 뺏지 않는다 · camOff: 꺼진 카메라
// sent: 불러들인 괴물이 문 앞에 닿을 때까지(내기, 깨진 침묵) · bet: 다음 방문을 넘기면 돈을 받는다 · noClock: 화면의 시각을 팔았다 · mute: 침묵이 끝나는 시각(0 = 없음) · warp: 사물함 문이 휘었다
// pawn: 다음 밤에 덜 갖고 시작할 돈 · skip: 다음 한 번은 옆 사무실로 간다 · fast: 그 뒤로 걸음이 빨라졌다 · pal: 47번이 아직 돈을 갚지 않았다(한 번 눈감아 주며 갚거나, 06:00에 갚는다) · repaid: 06:00에 갚았다
const PH = CFG.PHONE;
export const NO_DEAL = ['breath', 'gone'];   // 고를 것이 없는 전화
export function newPhone(rnd = Math.random) {
  const at = [between(PH.FIRST, rnd)]; if (rnd() < PH.SECOND_P) at.push(between(PH.SECOND, rnd));
  return { at, n: 0, phase: null, until: 0, offer: null, used: [], lureUntil: 0, darkUntil: 0, debt: 0, safe: false, camOff: null, sent: false, bet: false, noClock: false, mute: 0, warp: false, pawn: 0, skip: false, fast: false, pal: false, repaid: false };
}
export const isDark = (s) => s.elapsedTime < s.phone.darkUntil;
const doorBusy = (s) => s.mon.pos >= 3 || !!s.mon.fakeSide || s.mon.doomed;
const nextShock = (s, from) => s.news.find((n) => n.shock && n.t >= from);
function phoneStep(s, t, rnd, ev) {
  const p = s.phone, end = (why) => { const was = p.phase; p.phase = null; ev.push({ type: 'phoneEnd', why, was }); };
  if (p.phase && doorBusy(s)) end('cut');                                                          // 문 앞에 누가 왔다: 진짜와 가짜가 똑같이 끊긴다
  else if (p.phase && t >= p.until) { if (p.phase === 'ring') { p.lureUntil = t + PH.LURE; end('missed'); } else end('silent'); }
  if (p.phase || p.n >= p.at.length || t < p.at[p.n]) return;
  if (t > PH.LAST) p.n = p.at.length;
  else if (s.mon.pos === 0 && !doorBusy(s) && !s.hiding) { p.n++; p.phase = 'ring'; p.until = t + PH.RING; ev.push({ type: 'phoneRing' }); }
}
// 지금 그 제안을 할 수 있는가: 단계가 됐고, 약속을 지킬 시간이 남았고, 지킬 수 있는 약속이다
const canOffer = (s, k, t) => stageIdx(s) + 1 >= PH.FROM[k] && t <= (PH.UNTIL[k] ?? 9999) && (k !== 'news' || !!nextShock(s, t + PH.OFFER + PH.LEAD)) && (k !== 'kind' || s.market.cash >= PH.KIND);
// 수화기를 든다: 할 말을 고른다. 이 밤에 이미 한 제안은 하지 않고, 이번 도전에서 아직 못 들은 제안(s.heard)부터 한다
export function answerPhone(s, rnd = Math.random) {
  const p = s.phone, t = s.elapsedTime; if (s.ending || s.hiding || p.phase !== 'ring') return false;
  const free = Object.keys(PH.FROM).filter((k) => !p.used.includes(k) && canOffer(s, k, t)), fresh = free.filter((k) => !s.heard.includes(k)), pool = fresh.length ? fresh : free;
  let k = !pool.length || (!p.used.includes('breath') && rnd() < PH.BREATH_P) ? 'breath' : pool[Math.floor(rnd() * pool.length)];
  p.used.push(k); if (k !== 'breath' && !s.heard.includes(k)) s.heard.push(k);
  if (k === 'pawn' && stageIdx(s) + 1 >= CFG.STAGE.COUNT) k = 'gone';   // 마지막 밤에는 담보로 잡을 내일이 없다
  p.offer = k; p.phase = 'call'; p.until = t + (NO_DEAL.includes(k) ? PH.BREATH : PH.OFFER);
  return true;
}
// 받아들인다: 말한 그대로 지킨다(뉴스는 가짜 제보와 상관없이 실제로 일어날 방향). r.cash: 지금 들어온 돈(나갔으면 음수)
export function takeOffer(s, rnd = Math.random) {
  const p = s.phone, t = s.elapsedTime, k = p.offer; if (s.ending || p.phase !== 'call' || NO_DEAL.includes(k)) return null;
  p.phase = null; const r = { offer: k, cash: { loan: PH.LOAN, clock: PH.CLOCK, warp: PH.WARP, pawn: PH.PAWN, kind: -Math.min(PH.KIND, Math.max(0, Math.floor(s.market.cash))) }[k] || 0 };
  s.market.cash += r.cash;
  if (k === 'news') { const n = nextShock(s, t + PH.LEAD); p.darkUntil = t + PH.DARK; Object.assign(r, { sym: n.shock[0], up: n.shock[1] > 0, at: n.t }); }
  else if (k === 'loan') p.debt = PH.REPAY;
  else if (k === 'cctv') { p.safe = true; r.side = p.camOff = rnd() < 0.5 ? 'L' : 'R'; }
  else if (k === 'bet') p.bet = p.sent = true;
  else if (k === 'clock') p.noClock = true;
  else if (k === 'mute') p.mute = t + PH.MUTE;
  else if (k === 'warp') p.warp = true;
  else if (k === 'pawn') p.pawn = PH.PAWN_BACK;
  else if (k === 'next') p.skip = true;
  else if (k === 'kind') p.pal = true;
  return r;
}
export function hangUp(s) { if (s.phone.phase !== 'call') return false; s.phone.phase = null; return true; }
const pay = (s, ev, offer, amount) => { s.market.cash += amount; ev.push({ type: 'phonePay', offer, amount }); };
const payBet = (s, ev) => { if (s.phone.bet) { s.phone.bet = false; pay(s, ev, 'bet', PH.BET); } };   // 내기: 보낸 것이 왔다가 갔고 아직 살아 있다
// 06:00에 꼭 47번이 빌려 간 만큼까지만 모자라면 47번이 갚으러 온다: 47번도 바로 그 돈이 모자랐다. 이 밤에 이미 갚았으면(spared) 오지 않는다
function repay(s, ev) { const p = s.phone, gap = CFG.GOAL_CASH - s.market.cash; if (!p.pal || gap <= 0 || gap > PH.KIND) return; p.pal = false; p.repaid = true; s.market.cash += PH.KIND; ev.push({ type: 'repaid', amount: PH.KIND }); }
// 침묵 중에 새 주문을 냈다(main.js가 주문이 받아들여질 때마다 부른다): 돈은 없던 일이 되고 그것이 곧장 온다. 걸어 둔 지정가의 체결과 강제 청산은 어긴 것이 아니다
export function breakMute(s) { const p = s.phone; if (!p.mute) return false; p.mute = 0; p.sent = true; return true; }
// 05:30: 현금에서 갚는다. 모자라면 남은 빚은 현금이 생길 때마다 가져간다(주식으로 바꿔 두어도 피할 수 없다)
function collectDebt(s, t, ev) {
  const p = s.phone; if (!p.debt || t < PH.DUE) return;
  const amount = Math.min(p.debt, Math.max(0, Math.floor(s.market.cash)));
  if (amount > 0) { s.market.cash -= amount; p.debt -= amount; ev.push({ type: 'debt', amount, left: p.debt }); }
}

export const newMon = () => ({ side: null, pos: 0, moveAt: 0, attackAt: 0, cooldownUntil: 0, attacked: false, doomed: false, glitchUntil: 0, rattled: false, inside: false, burstAt: 0, heard: false, hunting: false, lockerAt: 0, lockerBurst: false, insideAt: 0, peekAt: 0, peekEnd: 0, seen: 0, spotted: false, fakeSide: null, fakeKnockEnd: 0, fakeUntil: 0 }); // pos 0=없음 1=복도 끝 2=문 근처 3=문 앞

// 판마다 다른 뉴스 일정: 고정 줄거리(STORY) 사이에 종목·시각·방향·규모·문구가 무작위인 시장 사건을 끼워 넣는다.
// 사건 = 제보(hint) → 몇 초 뒤 뉴스(news, 가격 충격). 일부는 가짜 제보(뉴스가 반대로), 제보 없는 기습 뉴스, 뉴스 없는 헛소문.
export function buildNews(rnd = Math.random) {
  const G = NEWS_GEN, out = STORY.map((n) => ({ ...n })), used = {};
  const pickSym = (t) => {
    const syms = Object.keys(NEWS_POOL).filter((k) => k !== 'TUNG' || t >= 186);   // TUNG은 03:00 상장 뒤에만
    let r = rnd() * syms.reduce((a, k) => a + G.WEIGHT[k], 0);
    for (const k of syms) if ((r -= G.WEIGHT[k]) <= 0) return k;
    return syms[0];
  };
  const pickTpl = (sym) => {   // 한 판에서 같은 사건은 되도록 한 번만
    const pool = NEWS_POOL[sym], u = (used[sym] = used[sym] || new Set());
    let free = pool.map((_, i) => i).filter((i) => !u.has(i)); if (!free.length) { u.clear(); free = pool.map((_, i) => i); }
    const i = free[Math.floor(rnd() * free.length)]; u.add(i); return pool[i];
  };
  const clear = (t) => !STORY.some((n) => Math.abs(n.t - t) < 4);   // 줄거리 뉴스와 겹치지 않게
  let t = between([14, 24], rnd), pair = 0;
  while (true) {
    const lag = between(G.LAG, rnd);
    if (t + lag > 344) break;
    if (!clear(t) || !clear(t + lag)) { t += 4; continue; }
    const sym = pickSym(t), tpl = pickTpl(sym), dir = rnd() < G.UP_P ? 'up' : 'down', r = rnd();
    const kind = r < G.SURPRISE_P ? 'surprise' : r < G.SURPRISE_P + G.RUMOR_P ? 'rumor' : rnd() < CFG.FAKE_HINT_P ? 'fake' : 'true';
    const res = kind === 'fake' ? (dir === 'up' ? 'down' : 'up') : dir;   // 실제로 일어나는 방향
    let mag = between(G.MAG[sym], rnd) * (res === 'down' ? between([0.6, 0.8], rnd) : 1);
    if (kind === 'fake') mag *= 0.6;
    pair++;
    // 제보 본문에 종목 이름이 없으면 꼬리표에 붙인다: [내부자 · ORION]
    if (kind !== 'surprise') out.push({ t: Math.round(t), tag: 'hint', text: (tpl[dir][0].includes(sym) ? '[내부자] ' : `[내부자 · ${sym}] `) + tpl[dir][0], sym, dir: dir === 'up' ? 1 : -1, pair });
    if (kind !== 'rumor') out.push({ t: Math.round(t + lag), tag: 'news', text: kind === 'fake' ? tpl[dir][2] : tpl[res][1], shock: [sym, res === 'up' ? mag : -mag, 4 + Math.floor(rnd() * 3)], pair });
    t += lag + between(G.GAP, rnd);
  }
  return out.sort((a, b) => a.t - b.t);
}

// carry: 밤과 밤 사이에 이어지는 전화의 약속 { owe: 담보로 잡힌 돈, heard: 이번 도전에서 들은 제안 }
export function createState(rnd = Math.random, stage = 1, perks = {}, carry = {}) {
  const market = createMarket(rnd), news = buildNews(rnd), phone = newPhone(rnd), owe = carry.owe || 0;
  market.cash += ((perks && perks.cash) || 0) * PK.cash.cash - owe; market.start = market.cash; // 비자금 보상, 어젯밤의 담보
  return {
    stage,                  // 1~CFG.STAGE.COUNT
    perks: { ...perks },    // 초과 수익 보상 (스테이지 사이에 유지)
    owe, heard: [...(carry.heard || [])],   // owe: 어젯밤 담보로 이만큼 덜 갖고 시작했다(이 밤을 다시 도전해도 같다)
    hunt: false,            // 사냥 모드: 이번 밤에 현금 목표에 닿은 뒤
    stolen: 0,              // 이번 밤에 괴물이 가져간 현금
    metDoor: false,         // 이번 밤에 진짜 괴물이 문 앞(3)까지 온 적이 있다: 그 뒤에만 가짜 노크가 나온다
    news, phone,
    mode: 'title',          // title | trade | office | cctv | hide | jumpscare
    paused: false,
    elapsedTime: 0,
    market,
    hiding: false, crouch: false, visits: 0, visited: false,   // crouch: 사물함에서 숙이고 있다(입력, main.js) · visits: 이번 밤에 뒤지고 나간 횟수 · visited: 이번 은신 중에 들어왔다 나갔다
    hiddenUntil: 0, hideCooldownUntil: 0, lockSide: null, lockUntil: 0, lockCooldownUntil: 0,
    mon: newMon(), nextMonTick: 1,
    nextTick: 1, newsIdx: 0,
    ending: null,           // CLEAR(다음 스테이지) | GOOD(최종 스테이지 클리어) | NORMAL | BAD
  };
}

export const hideCooldownLeft = (s) => Math.max(0, s.hideCooldownUntil - s.elapsedTime);
// 문 잠그기: 한쪽 문을 LOCK.SECONDS초 잠근다. 그동안 그쪽 복도의 괴물이 문 앞(3)으로 오려 하면 잠긴 손잡이만 덜컥이고 물러간다(강탈 없음).
// 이미 문 앞(3)에 온 괴물에게는 잠기지 않는다(재사용 대기도 쓰지 않는다. CCTV·문구멍에 괴물이 보이는 때라 진짜·가짜를 새로 알려 주지 않는다). 가짜 노크에는 소용없다. 반대쪽 문을 잠그면 헛수고 → CCTV·문구멍으로 어느 쪽인지 봐야 한다.
export const lockCooldownLeft = (s) => Math.max(0, (s.lockCooldownUntil || 0) - s.elapsedTime);
export const lockedSide = (s) => (s.lockSide && s.elapsedTime < s.lockUntil ? s.lockSide : null);
export function lockDoor(s, side) {
  if (s.ending || (side !== 'L' && side !== 'R')) return { ok: false, msg: '' };
  if (s.mon.doomed) return { ok: false, msg: '너무 늦었다. 전 재산을 잃었다.' };
  const cd = lockCooldownLeft(s);
  if (cd > 0) return { ok: false, msg: `문 잠금 재사용 대기 ${Math.ceil(cd)}초` };
  if (s.mon.pos >= 3 && s.mon.side === side) return { ok: false, msg: '늦었다. 그것이 이미 문 앞에 서 있다.' };
  s.lockSide = side; s.lockUntil = s.elapsedTime + CFG.LOCK.SECONDS; s.lockCooldownUntil = s.elapsedTime + CFG.LOCK.COOLDOWN;
  return { ok: true };
}

export function startHide(s) {
  if (s.ending) return { ok: false, msg: '' };
  if (s.mon.doomed || s.mon.burstAt) return { ok: false, msg: '너무 늦었습니다. 숨을 수 없습니다.' };
  if (s.hiding) return { ok: false, msg: '이미 은신 중입니다.' };
  const cd = hideCooldownLeft(s);
  if (cd > 0) return { ok: false, msg: `은신 재사용 대기 ${Math.ceil(cd)}초` };
  s.hiding = true; s.visited = false; s.hiddenUntil = s.elapsedTime + hideSeconds(s);
  const m = s.mon; // 노크 중(손잡이 신호 전)에 사물함에 들어가면 소리를 듣는다 → 곧장 들어와 사물함 철문을 연다
  if (m.pos === 3 && !m.rattled && !m.burstAt) { m.heard = true; m.attackAt = Math.min(m.attackAt, s.elapsedTime + M.HEARD_OPEN); }
  return { ok: true };
}

// 퉁퉁퉁사후르가 문 앞에서 시간 안에 물러가지 않으면 습격 → BAD.
export function judge(s) {
  if (s.mon.attacked) return 'BAD';
  if (s.elapsedTime >= CFG.GAME_SECONDS) {
    if (s.market.cash < CFG.GOAL_CASH) return 'NORMAL';
    return (s.stage || 1) >= CFG.STAGE.COUNT ? 'GOOD' : 'CLEAR';
  }
  return null;
}

// 왜 깨지 못했나. 엔딩 화면과 조간, 다음 밤의 단말기 기록이 함께 쓴다: doomed 파산 · peek 틈으로 눈이 마주쳤다 · early 노크 중에 숨었다 · again 나온 지 얼마 안 돼 다시 숨지 못했다 · late 숨지 않았다 · short 06:00에 돈이 모자랐다 · null 깼다
export function causeOf(s) {
  const m = s.mon; if (s.ending === 'NORMAL') return 'short'; if (s.ending !== 'BAD') return null;
  return m.doomed ? 'doomed' : m.spotted ? 'peek' : m.lockerBurst ? 'early' : s.hideCooldownUntil > m.burstAt - M.BURST ? 'again' : 'late';
}

const between = (a, rnd) => a[0] + rnd() * (a[1] - a[0]);
const arrive = (s, t, rnd) => { s.mon.graceLen = between(M.DOOR_GRACE, rnd); s.mon.attackAt = t + s.mon.graceLen; }; // 문 앞 도착: 유예 시간은 매번 다르다
function maybeGlitch(s, t, rnd) { if (s.mon.pos < 3 && rnd() < glitchP(s)) s.mon.glitchUntil = t + between(M.GLITCH_SEC, rnd); }
const monStep = (s, rnd) => (M.STEP_MIN + rnd() * (M.STEP_MAX - M.STEP_MIN)) * (1 - M.SPEEDUP * night(s)) * mul(s, 'STEP') * (s.phone.fast ? PH.FAST : 1);
function monLeave(s, t, ev) { const from = s.mon.pos, side = s.mon.side, inside = s.mon.inside; s.mon.pos = 0; s.mon.rattled = s.mon.inside = s.mon.heard = s.mon.hunting = s.mon.lockerBurst = s.mon.spotted = false; s.mon.burstAt = s.mon.lockerAt = s.mon.insideAt = s.mon.peekAt = s.mon.peekEnd = s.mon.seen = 0; s.mon.side = null; s.mon.cooldownUntil = t + (from >= 3 ? CFG.STAGE.SEARCH_GAP[stageIdx(s)] : M.MIN_GAP * (s.hunt ? CFG.HUNT_MODE.MIN_GAP : 1)); ev.push({ type: 'monLeave', from, side, inside }); }   // inside: 사무실을 뒤지고 나감(문 열고 닫는 소리)

// 매초: 무작위 출현 판정 (밤이 깊을수록 확률 상승)
// 가짜 노크: 괴물 없이 한쪽 문에서 노크만 들린다(노크 → 조용 → 사라짐). 거래 화면에서는 진짜와 똑같이 보이고, CCTV·문구멍·사무실 화면으로만 가려낸다.
// 속아서 숨어도 은신 재사용 대기만 쓰고, 끝난 뒤 FAKE_GAP초(> 은신 재사용 대기) 동안 진짜는 나오지 않는다: 가짜 때문에 피할 수 없는 죽음이 생기지 않게.
export const fakeActive = (s) => !!s.mon.fakeSide;
// 정적: 노크가 멈춘 뒤 문이 열리거나(진짜) 기척이 사라질(가짜) 때까지. 진짜와 가짜가 똑같이 조용해지고, 문고리 소리는 진짜만 handleAt부터 난다.
export const beforeHush = (s, lead) => { const m = s.mon, t = s.elapsedTime; return m.fakeSide ? t < m.fakeKnockEnd && t >= m.fakeKnockEnd - lead : m.pos === 3 && !m.rattled && !m.heard && !m.doomed && !m.burstAt && t >= m.attackAt - doorCue(s) - lead; }; // 정적이 오기 lead초 전부터
export const hushed = (s) => { const m = s.mon; return m.fakeSide ? s.elapsedTime >= m.fakeKnockEnd : m.pos === 3 && !!m.rattled && !m.inside && !m.hunting && !m.burstAt; };
export const handleSec = (s) => doorCue(s) * (1 - M.HUSH_K); // 문고리 소리부터 문이 열리기까지(초): 화면에 보여 주는 '숨을 시간'
export const handleAt = (s) => s.mon.attackAt - handleSec(s);
function fakeKnock(s, t, rnd, ev) {
  const m = s.mon;
  if (m.fakeSide) { if (t >= m.fakeUntil) { m.fakeSide = null; ev.push({ type: 'fakeEnd' }); } return true; }
  if (!s.metDoor) return false;   // 이번 밤에 진짜가 문 앞까지 온 적이 있어야 가짜 노크가 나온다(규칙을 배우기 전에 속이지 않게)
  if (rnd() >= M.FAKE_P) return false;
  m.fakeSide = rnd() < 0.5 ? 'L' : 'R'; m.fakeKnockEnd = t + between(M.FAKE_KNOCK_SEC, rnd); m.fakeUntil = m.fakeKnockEnd + between(M.FAKE_SILENT_SEC, rnd);
  m.cooldownUntil = Math.max(m.cooldownUntil, m.fakeUntil + M.FAKE_GAP);
  ev.push({ type: 'fakeKnock', side: m.fakeSide });
  return true;
}

function monsterSpawn(s, t, rnd, ev) {
  const m = s.mon, sent = s.phone.sent;   // 전화가 보냈다: 확률을 기다리지 않고 곧장 온다. 가짜 노크도 없다. 다만 다시 숨을 수 있게 된 뒤에 나타난다(피할 수 없는 죽음이 없게)
  if (m.pos !== 0 || t < M.FIRST_AT || m.doomed) return;
  if (m.fakeSide || !sent && t >= m.cooldownUntil) { if (fakeKnock(s, t, rnd, ev)) return; }
  if (t < m.cooldownUntil) return;
  const p = (M.BASE_P + M.RAMP_P * night(s)) * mul(s, 'P') * (t < s.phone.lureUntil ? PH.LURE_P : 1) * (t < s.phone.darkUntil ? PH.DARK_P : 1);   // 안 받은 전화의 벨소리와 어둠이 그것을 부른다
  if (sent ? s.hiding || t < s.hideCooldownUntil : rnd() >= p) return;
  m.side = rnd() < 0.5 ? 'L' : 'R'; m.pos = rnd() < M.AMBUSH_P ? 2 : 1; m.moveAt = t + monStep(s, rnd);
  maybeGlitch(s, t, rnd);
  ev.push({ type: 'monMove', pos: m.pos, side: m.side });
}

// 매 프레임: 이동·습격.
// 문 앞(3): 노크 → (DOOR_CUE초 전) 노크가 멈추고 손잡이가 돌아감 → attackAt에 문을 연다.
//   손잡이 신호 뒤에 사물함에 들어가 있으면: 들어와 뒤지다가 은신이 끝날 때 떠난다.
//   너무 일찍(노크 중에) 숨으면: 사물함 소리를 듣고 곧장 들어와 사물함 철문을 벌컥 열고 덮친다.
//   안 숨으면: 출입문을 벌컥 열고(BURST초 뒤) 덮친다.
function monsterMove(s, t, dt, rnd, ev) {
  const m = s.mon;
  if (m.pos === 0) return;
  if (m.pos < 3 && t >= m.moveAt) {
    if (!s.phone.sent && rnd() < (m.pos === 1 ? M.RETREAT_P : M.RETREAT2_P) * mul(s, 'RETREAT')) { monLeave(s, t, ev); return; }
    const next = Math.min(3, m.pos + (rnd() < M.SKIP_P ? 2 : 1));
    if (next === 3 && lockedSide(s) === m.side) { const side = m.side; monLeave(s, t, ev); ev.push({ type: 'lockRepel', side }); return; } // 잠긴 문: 손잡이만 덜컥이고 물러간다
    if (next === 3 && s.phone.skip) { const side = m.side; s.phone.skip = false; s.phone.fast = true; monLeave(s, t, ev); m.cooldownUntil = Math.max(m.cooldownUntil, t + PH.NEXT_GAP); ev.push({ type: 'neighbor', side }); return; } // 전화로 한 약속: 이번에는 옆 사무실로 간다
    m.pos = next; m.moveAt = t + monStep(s, rnd);
    if (m.pos === 3) { s.metDoor = true; s.phone.sent = false; arrive(s, t, rnd); } else maybeGlitch(s, t, rnd);
    ev.push({ type: 'monMove', pos: m.pos, side: m.side });
  } else if (m.pos === 3) {
    if (m.burstAt) { if (t >= m.burstAt && !m.attacked) { m.attacked = true; ev.push({ type: 'monAttack' }); } return; }
    if (m.hunting) { if (t >= m.lockerAt) { m.lockerBurst = true; m.burstAt = t + M.LOCKER_BURST; ev.push({ type: 'lockerBurst' }); } return; }
    if (m.inside) { // 들여다보는 중에 서 있으면 눈이 마주친다: 곧바로 사물함을 벌컥 연다
      if (m.peekAt && t >= m.peekAt && t < m.peekEnd && !s.crouch && (m.seen += dt) >= PE.SEEN) { m.spotted = m.heard = m.lockerBurst = true; m.burstAt = t + M.LOCKER_BURST; ev.push({ type: 'lockerBurst', spotted: true }); }
      return;
    }
    if (!m.rattled && !m.heard && !m.doomed && t >= m.attackAt - doorCue(s)) { m.rattled = true; ev.push({ type: 'doorRattle', side: m.side }); }
    if (t >= m.attackAt) {
      if (s.hiding && m.heard) { m.hunting = true; m.lockerAt = t + M.HUNT; ev.push({ type: 'monEnter', side: m.side, hunting: true }); }
      else if (s.hiding && !m.doomed) {
        m.inside = true; m.insideAt = t;
        if (s.phone.warp || (s.visits > 0 || (s.stage || 1) > 1) && rnd() < PE.P) { m.peekAt = t + PE.WARN; m.peekEnd = m.peekAt + between(PE.SEC, rnd); s.hiddenUntil = m.peekEnd + PE.LEAVE; }
        ev.push({ type: 'monEnter', side: m.side, peek: !!m.peekAt });
      }
      else if (s.phone.pal && !m.doomed) { const side = m.side; s.phone.pal = false; monLeave(s, t, ev); ev.push({ type: 'spared', side }); pay(s, ev, 'kind', PH.KIND); payBet(s, ev); }   // 47번에게 돈을 빌려줬다: 숨지 못했어도 이번 한 번은 돌아간다
      else { m.burstAt = t + M.BURST; ev.push({ type: 'doorBurst', side: m.side }); }
    }
  }
}

// dt초만큼 진행하고 UI가 처리할 이벤트 목록을 돌려준다.
export function advance(s, dt, rnd = Math.random) {
  const ev = [];
  if (s.ending || dt <= 0) return ev;
  s.elapsedTime = Math.min(CFG.GAME_SECONDS, s.elapsedTime + dt);
  const t = s.elapsedTime;

  while (s.nextTick <= t) { s.nextTick++; tickPrices(s.market, rnd); for (const f of checkLimits(s.market)) ev.push({ type: 'orderFill', ...f }); }

  for (const sym of liquidate(s.market)) ev.push({ type: 'liquidate', sym });

  while (s.newsIdx < s.news.length && s.news[s.newsIdx].t <= t) {
    const n = s.news[s.newsIdx++];
    if (n.list) listStock(s.market, n.list);
    if (n.shock) addShock(s.market, ...n.shock);
    ev.push({ type: 'news', item: n });
  }


  if (s.hiding && t >= s.hiddenUntil && !s.mon.heard) { // 들킨 경우에는 사물함 안에 갇힌 채로 끝까지
    const m = s.mon, found = m.inside, stay = s.crouch && (found || s.visited) && t < s.hiddenUntil + PE.STAY; // 숙이고 있으면 괴물이 나간 뒤에도 일어설 때까지 사물함에 머문다
    if (!stay) {
    s.hiding = s.crouch = false;
    s.hideCooldownUntil = t + hideCooldown(s);
    if (s.visited) m.cooldownUntil = Math.max(m.cooldownUntil, t + CFG.STAGE.SEARCH_GAP[stageIdx(s)]); // 늦게 나와도 은신 대기보다 먼저 다시 오지 않게
    s.visited = false;
    ev.push({ type: 'hideEnd', early: m.pos >= 3 && !m.inside && !m.burstAt, cooldown: hideCooldown(s) }); // early: 문을 열기 전에 은신이 끝났다(너무 일찍 숨음)
    }
    if (found) { s.visits = (s.visits || 0) + 1; s.visited = s.hiding; // 사무실을 뒤지던 괴물은 아무도 못 찾고, 현금 일부를 챙겨 떠난다
      const amount = s.phone.safe ? 0 : Math.floor(s.market.cash * stealRate(s));
      if (s.phone.safe) ev.push({ type: 'steal', amount, kept: true });   // 전화로 한 약속: 뒤지기만 하고 나간다
      if (amount > 0) { s.market.cash -= amount; s.stolen = (s.stolen || 0) + amount; ev.push({ type: 'steal', amount }); }
      payBet(s, ev); monLeave(s, t, ev);
    }
  }

  collectDebt(s, t, ev);
  if (s.phone.mute && t >= s.phone.mute) { s.phone.mute = 0; pay(s, ev, 'mute', PH.MUTE_PAY); }   // 침묵을 지켰다

  // 전 재산 상실: 퉁퉁퉁사후르가 곧장 문 앞에 나타나 습격한다 (은신 불가). 사무실을 뒤지는 중이면 나간 뒤에 되돌아오고, 사물함 안에 있으면 그 사물함으로 온다(heard)
  if (!s.mon.doomed && !s.mon.inside && !s.mon.hunting && !s.mon.burstAt && t < CFG.GAME_SECONDS && totalAssets(s.market) < CFG.BROKE_BELOW) {
    const m = s.mon; m.fakeSide = null; m.doomed = true; if (s.hiding) m.heard = true; m.side = m.side || (rnd() < 0.5 ? 'L' : 'R'); m.pos = 3; m.graceLen = CFG.DOOM_SECONDS; m.attackAt = t + m.graceLen;
    ev.push({ type: 'doom', side: m.side });
  }

  // 현금이 목표에 처음 닿으면 사냥 모드 (이후 현금이 줄어도 해제되지 않는다)
  if (!s.hunt && t < CFG.GAME_SECONDS && s.market.cash >= CFG.GOAL_CASH) { s.hunt = true; ev.push({ type: 'hunt' }); }

  while (s.nextMonTick <= t) { const mt = s.nextMonTick++; monsterSpawn(s, mt, rnd, ev); }
  monsterMove(s, t, dt, rnd, ev);
  phoneStep(s, t, rnd, ev);
  if (t >= CFG.GAME_SECONDS && !s.mon.attacked) { payBet(s, ev); repay(s, ev); }   // 보낸 것이 아직 오는 중에 아침이 됐다: 살아남았으니 준다

  const end = judge(s);
  if (end) { s.ending = end; ev.push({ type: 'ending', ending: end }); }
  return ev;
}

export function clockText(sec) {
  const m = Math.floor((sec * 360) / CFG.GAME_SECONDS + 1e-6);   // 185/360*360 = 184.999… 같은 소수점 오차로 1분 밀리지 않게
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}
