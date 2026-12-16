// 시간 진행 · 뉴스 · 괴물 · 은신 · 엔딩 판정. 순수 로직(DOM 없음).
import { CFG, NEWS } from './config.js';
import { createMarket, tickPrices, addShock, listStock } from './market.js';

const H = CFG.HIDE, M = CFG.MON;
const night = (s) => Math.min(1, s.elapsedTime / CFG.GAME_SECONDS); // 0(00:00)~1(04:00)

export const newMon = () => ({ side: null, pos: 0, moveAt: 0, attackAt: 0, cooldownUntil: 0, attacked: false }); // pos 0=없음 1=복도 끝 2=문 근처 3=문 앞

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
  if (s.hiding) return { ok: false, msg: '이미 은신 중입니다.' };
  const cd = hideCooldownLeft(s);
  if (cd > 0) return { ok: false, msg: `은신 재사용 대기 ${Math.ceil(cd)}초` };
  s.hiding = true; s.hiddenUntil = s.elapsedTime + H.SECONDS;
  return { ok: true };
}

// 퉁퉁퉁사후르가 문 앞에서 시간 안에 물러가지 않으면 습격 → BAD.
export function judge(s) {
  if (s.mon.attacked) return 'BAD';
  if (s.elapsedTime >= CFG.GAME_SECONDS) return s.market.cash >= CFG.GOAL_CASH ? 'GOOD' : 'NORMAL';
  return null;
}

const monStep = (s, rnd) => (M.STEP_MIN + rnd() * (M.STEP_MAX - M.STEP_MIN)) * (1 - M.SPEEDUP * night(s));
function monLeave(s, t, ev) { const from = s.mon.pos; s.mon.pos = 0; s.mon.side = null; s.mon.cooldownUntil = t + M.MIN_GAP; ev.push({ type: 'monLeave', from }); }

// 매초: 무작위 출현 판정 (밤이 깊을수록 확률 상승)
function monsterSpawn(s, t, rnd, ev) {
  const m = s.mon;
  if (m.pos !== 0 || t < M.FIRST_AT || t < m.cooldownUntil) return;
  const p = M.BASE_P + M.RAMP_P * night(s);
  if (rnd() >= p) return;
  m.side = rnd() < 0.5 ? 'L' : 'R'; m.pos = 1; m.moveAt = t + monStep(s, rnd);
  ev.push({ type: 'monMove', pos: 1, side: m.side });
}

// 매 프레임: 이동·습격. 은신 중에는 습격 타이머가 멈춘다.
function monsterMove(s, t, dt, rnd, ev) {
  const m = s.mon;
  if (m.pos === 0) return;
  if (m.pos < 3 && t >= m.moveAt) {
    if (m.pos === 1 && rnd() < M.RETREAT_P) { monLeave(s, t, ev); return; }
    m.pos++; m.moveAt = t + monStep(s, rnd);
    if (m.pos === 3) m.attackAt = t + M.DOOR_GRACE;
    ev.push({ type: 'monMove', pos: m.pos, side: m.side });
  } else if (m.pos === 3) {
    if (s.hiding) m.attackAt += dt;
    else if (t >= m.attackAt) { m.attacked = true; ev.push({ type: 'monAttack' }); }
  }
}

// dt초만큼 진행하고 UI가 처리할 이벤트 목록을 돌려준다.
export function advance(s, dt, rnd = Math.random) {
  const ev = [];
  if (s.ending || dt <= 0) return ev;
  s.elapsedTime = Math.min(CFG.GAME_SECONDS, s.elapsedTime + dt);
  const t = s.elapsedTime;

  while (s.nextTick <= t) { s.nextTick++; tickPrices(s.market, rnd); }

  while (s.newsIdx < NEWS.length && NEWS[s.newsIdx].t <= t) {
    const idx = s.newsIdx++;
    let n = NEWS[idx];
    if (s.fake && s.fake[idx]) n = { ...n, text: n.alt.text, shock: [n.shock[0], n.alt.pct, n.shock[2]] }; // 가짜 제보: 반대 결과
    if (n.list) listStock(s.market, n.list);
    if (n.shock) addShock(s.market, ...n.shock);
    ev.push({ type: 'news', item: n });
  }


  if (s.hiding && t >= s.hiddenUntil) {
    s.hiding = false;
    s.hideCooldownUntil = t + H.COOLDOWN;
    ev.push({ type: 'hideEnd' });
    if (s.mon.pos >= 3) monLeave(s, t, ev); // 숨어 있는 동안 문 앞에 온 괴물은 포기하고 떠난다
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
