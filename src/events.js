// 시간 진행 · 뉴스 · 괴물 · 은신 · 엔딩 판정. 순수 로직(DOM 없음).
import { CFG, NEWS } from './config.js';
import { createMarket, tickPrices, addShock, listStock, liquidate, totalAssets, checkLimits } from './market.js';

const H = CFG.HIDE, M = CFG.MON;
const night = (s) => Math.min(1, s.elapsedTime / CFG.GAME_SECONDS); // 0(00:00)~1(04:00)

export const newMon = () => ({ side: null, pos: 0, moveAt: 0, attackAt: 0, cooldownUntil: 0, attacked: false, doomed: false, glitchUntil: 0, rattled: false, inside: false, burstAt: 0, heard: false, hunting: false, lockerAt: 0, lockerBurst: false }); // pos 0=없음 1=복도 끝 2=문 근처 3=문 앞

// 제보(hint) 바로 뒤에 오는 충격 뉴스 중 일부는 '가짜 제보'로 정해져, 반대 방향(alt)으로 나온다.
function rollFakeHints(rnd) {
  const fake = {};
  NEWS.forEach((n, i) => { if (n.shock && n.alt && NEWS.slice(0, i).some((x) => x.tag === 'hint') && rnd() < CFG.FAKE_HINT_P) fake[i] = true; });
  return fake;
}

export function createState(rnd = Math.random) {
  return {
    fake: rollFakeHints(rnd),
    mode: 'title',          // title | trade | office | cctv | hide | jumpscare
    paused: false,
    elapsedTime: 0,
    market: createMarket(rnd),
    hiding: false, hiddenUntil: 0, hideCooldownUntil: 0,
    mon: newMon(), nextMonTick: 1,
    nextTick: 1, newsIdx: 0,
    ending: null,           // GOOD | NORMAL | BAD
  };
}

export const hideCooldownLeft = (s) => Math.max(0, s.hideCooldownUntil - s.elapsedTime);

export function startHide(s) {
  if (s.ending) return { ok: false, msg: '' };
  if (s.mon.doomed || s.mon.burstAt) return { ok: false, msg: '너무 늦었습니다. 숨을 수 없습니다.' };
  if (s.hiding) return { ok: false, msg: '이미 은신 중입니다.' };
  const cd = hideCooldownLeft(s);
  if (cd > 0) return { ok: false, msg: `은신 재사용 대기 ${Math.ceil(cd)}초` };
  s.hiding = true; s.hiddenUntil = s.elapsedTime + H.SECONDS;
  const m = s.mon; // 노크 중(손잡이 신호 전)에 사물함에 들어가면 소리를 듣는다 → 곧장 들어와 사물함 철문을 연다
  if (m.pos === 3 && !m.rattled && !m.burstAt) { m.heard = true; m.attackAt = Math.min(m.attackAt, s.elapsedTime + M.HEARD_OPEN); }
  return { ok: true };
}

// 퉁퉁퉁사후르가 문 앞에서 시간 안에 물러가지 않으면 습격 → BAD.
export function judge(s) {
  if (s.mon.attacked) return 'BAD';
  if (s.elapsedTime >= CFG.GAME_SECONDS) return s.market.cash >= CFG.GOAL_CASH ? 'GOOD' : 'NORMAL';
  return null;
}

const between = (a, rnd) => a[0] + rnd() * (a[1] - a[0]);
const arrive = (s, t, rnd) => { s.mon.graceLen = between(M.DOOR_GRACE, rnd); s.mon.attackAt = t + s.mon.graceLen; }; // 문 앞 도착: 유예 시간은 매번 다르다
function maybeGlitch(s, t, rnd) { if (s.mon.pos < 3 && rnd() < M.GLITCH_P) s.mon.glitchUntil = t + between(M.GLITCH_SEC, rnd); }
const monStep = (s, rnd) => (M.STEP_MIN + rnd() * (M.STEP_MAX - M.STEP_MIN)) * (1 - M.SPEEDUP * night(s));
function monLeave(s, t, ev) { const from = s.mon.pos; s.mon.pos = 0; s.mon.rattled = s.mon.inside = s.mon.heard = s.mon.hunting = s.mon.lockerBurst = false; s.mon.burstAt = s.mon.lockerAt = 0; s.mon.side = null; s.mon.cooldownUntil = t + (from >= 3 ? M.SEARCH_GAP : M.MIN_GAP); ev.push({ type: 'monLeave', from }); }

// 매초: 무작위 출현 판정 (밤이 깊을수록 확률 상승)
function monsterSpawn(s, t, rnd, ev) {
  const m = s.mon;
  if (m.pos !== 0 || t < M.FIRST_AT || t < m.cooldownUntil) return;
  const p = M.BASE_P + M.RAMP_P * night(s);
  if (rnd() >= p) return;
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
    if (rnd() < (m.pos === 1 ? M.RETREAT_P : M.RETREAT2_P)) { monLeave(s, t, ev); return; }
    m.pos = Math.min(3, m.pos + (rnd() < M.SKIP_P ? 2 : 1)); m.moveAt = t + monStep(s, rnd);
    if (m.pos === 3) arrive(s, t, rnd); else maybeGlitch(s, t, rnd);
    ev.push({ type: 'monMove', pos: m.pos, side: m.side });
  } else if (m.pos === 3) {
    if (m.burstAt) { if (t >= m.burstAt && !m.attacked) { m.attacked = true; ev.push({ type: 'monAttack' }); } return; }
    if (m.hunting) { if (t >= m.lockerAt) { m.lockerBurst = true; m.burstAt = t + M.LOCKER_BURST; ev.push({ type: 'lockerBurst' }); } return; }
    if (m.inside) return;
    if (!m.rattled && !m.heard && !m.doomed && t >= m.attackAt - M.DOOR_CUE) { m.rattled = true; ev.push({ type: 'doorRattle', side: m.side }); }
    if (t >= m.attackAt) {
      if (s.hiding && m.heard && !m.doomed) { m.hunting = true; m.lockerAt = t + M.HUNT; ev.push({ type: 'monEnter', side: m.side, hunting: true }); }
      else if (s.hiding && !m.doomed) { m.inside = true; ev.push({ type: 'monEnter', side: m.side }); }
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

  while (s.newsIdx < NEWS.length && NEWS[s.newsIdx].t <= t) {
    const idx = s.newsIdx++;
    let n = NEWS[idx];
    if (s.fake && s.fake[idx]) n = { ...n, text: n.alt.text, shock: [n.shock[0], n.alt.pct, n.shock[2]] }; // 가짜 제보: 반대 결과
    if (n.list) listStock(s.market, n.list);
    if (n.shock) addShock(s.market, ...n.shock);
    ev.push({ type: 'news', item: n });
  }


  if (s.hiding && t >= s.hiddenUntil && !s.mon.heard) { // 들킨 경우에는 사물함 안에 갇힌 채로 끝까지
    s.hiding = false;
    s.hideCooldownUntil = t + H.COOLDOWN;
    const m = s.mon, found = m.inside;
    ev.push({ type: 'hideEnd', early: m.pos >= 3 && !m.inside && !m.burstAt }); // early: 문을 열기 전에 은신이 끝났다(너무 일찍 숨음)
    if (found) monLeave(s, t, ev); // 사무실을 뒤지던 괴물은 아무도 못 찾고 떠난다
  }

  // 전 재산 상실: 퉁퉁퉁사후르가 곧장 문 앞에 나타나 습격한다 (은신 불가)
  if (!s.mon.doomed && t < CFG.GAME_SECONDS && totalAssets(s.market) < CFG.BROKE_BELOW) {
    const m = s.mon; m.doomed = true; m.side = m.side || (rnd() < 0.5 ? 'L' : 'R'); m.pos = 3; m.graceLen = CFG.DOOM_SECONDS; m.attackAt = t + m.graceLen;
    ev.push({ type: 'doom', side: m.side });
  }

  while (s.nextMonTick <= t) { const mt = s.nextMonTick++; monsterSpawn(s, mt, rnd, ev); }
  monsterMove(s, t, dt, rnd, ev);

  const end = judge(s);
  if (end) { s.ending = end; ev.push({ type: 'ending', ending: end }); }
  return ev;
}

export function clockText(sec) {
  const m = Math.floor((sec / CFG.GAME_SECONDS) * 240);
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
}
