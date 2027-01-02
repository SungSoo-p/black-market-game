import './style.css';
import './mobile.css';
import { CFG, STOCKS, SECRETS, FX, TRACES, CALLS, REPAID } from './config.js';
import { createState, newMon, advance, startHide, hideCooldownLeft, clockText, buildNews, rewardPicks, canPick, addPerk, stealRate, hideCooldown, hideSeconds, doorCue, fakeActive, lockDoor, lockedSide, lockCooldownLeft, hushed, beforeHush, handleAt, handleSec, newPhone, answerPhone, takeOffer, hangUp, breakMute, NO_DEAL, isDark, causeOf } from './events.js';
import { maxLevOf, placeLimit, cancelOrder, buy, sell, shortOpen, shortCover, sellAll, maxBuy, avgPrice, avgShortPrice, shortPnl, maxShort, liqPrice, liqDistance, totalAssets, profitRate, goalRate } from './market.js';
import { drawChart } from './chart.js';
import { createOffice } from './office.js';
import { VISIT } from './motion.js';
import * as sfx from './audio.js';
import { initCrt, setRisk as crtRisk, burst as crtBurst, shake as shakeScreen, titleMode, updateBarrelMap, drawBezel } from './crt.js';
import { initTape, tapeTick, tapePlay, tapePause, tapeStop, tapeRewind, tapeHit, osdOff } from './vhs.js';
import { dots, installDot } from './dot.js';
installDot();
import { initMobile, isPhone, isTouch, tt, fitUi, uiZ } from './mobile.js';
import { initApp, canFull, isFull, setFull, quitApp, canInstall, install, howTo, sendWays, sendFile, site } from './app.js';
import { story, develop, print, fill, won } from './paper.js';

const $ = (id) => document.getElementById(id);
const fe = (n) => Math.round(n).toLocaleString('ko-KR');
const lev = () => Number($('lev').value) || 1;
let otype = 'market', hoverY = null, ordKey = '', ordLast = null; // 주문 방식 · 차트 십자선 높이 · 주문/체결 목록 갱신 키
const SIDES = { buy, sell, short: shortOpen, cover: shortCover };
const LABEL = { buy: '매수(롱)', sell: '매도(롱 청산)', short: '공매도(숏)', cover: '환매(숏 청산)' };
const TEXT_BEND = 0.13; // 타이틀 글자 휨 정도 (배경 3D는 office.js의 k)
const SCREEN_BEND = 0.05; // 거래 화면·공지·계약서 휨 정도 (SVG 필터 #crt-bend). 클수록 작은 글씨가 흐려진다

let S = createState();
// 다른 탭·앱으로 가면 일시정지(mobile.js). onAway: 일시정지가 없는 타이틀·엔딩에서는 소리만 멈췄다가 돌아오면 잇는다
initMobile({ onLayout: () => { closeMenu(); fitUi(); bendMaps(); setBend(); resize3d(); forceChart = true; }, onLeave: () => { if (!S.paused) pause(true); }, onAway: (away) => { if (!S.paused && !document.body.classList.contains('off')) sfx.suspendAudio(away); } });
// 전체 화면이 풀리면(ESC 길게, 휴대폰에서 다른 앱으로) 일시정지한다
initApp({ idle: () => (!playing() || S.paused) && !howOpen(), onLeave: () => { if (!S.paused) pause(true); }, onChange: () => fullLabel(), onApp: () => installButton(), onInstalled: () => { $('btn-install').hidden = true; $('po-msg').textContent = '설치했습니다. BLACK MARKET 아이콘으로 켜세요.'; } });
let office = null;
let sel = 'ORION', side = 'long', act = 'open', feedF = 'all', fillSeen = new WeakSet();
let quality = { scale: 1, fps: 60 };
let lastUi = 0, lastTick = -1, forceChart = true, lastFrame = performance.now(), jumpT = 0, lastStage = 0;
let timers = { drum: 2, knock: 3, step: 2 };
let cctvSide = 'L', cctvFrom = 'office', peepSide = null; // peepSide: 문구멍으로 보고 있는 문('L'|'R'|null, 사무실 화면 안의 상태)
const playing = () => S.mode !== 'title' && !S.ending;
const canTrade = () => playing() && !S.paused && !S.hiding;   // 일시정지 창이 떠 있어도 포커스는 수량 칸에 남아 Enter가 들어온다
// 괴물이 문 앞까지 걸어오는 모습을 보고 있는 동안(doorWait)에는 아직 문 앞이 아니다: 노크·붉은 빛·음악은 멈춰 설 때 함께 시작된다. 규칙의 시각(events.js)은 그대로고, 안 보고 있으면 기다리지 않는다
let doorWait = null, lockWait = null, hidWalk = false;   // lockWait: 잠긴 문까지 걸어오는 중 { side, at }. 손잡이에 닿을 때 덜컥인다 · hidWalk: 노크가 나기 전, 걸어오는 것을 보고 숨었다(사망 안내 문구용. 판정은 노크 중에 숨은 것과 같다)
const monNear = () => (doorWait ? Math.min(2, S.mon.pos) : S.mon.pos), watching = (side) => (S.mode === 'office' || S.mode === 'cctv') && office.sees(side);
const doorNear = () => monNear() >= 3 || fakeActive(S); // 문 앞에 누군가 있다(진짜·가짜 노크 공통)
// 문 앞에 누군가 있는 동안 거래 화면은 흔들지 않는다: 차트 테두리와 소리만 바뀌고 숫자·버튼은 제자리(클릭이 빗나가지 않게)
const crtShake = (ms) => { if (S.mode === 'trade' && doorNear()) return; shakeScreen(ms); };

// 화면에 보이는 시각. 전화에 시계를 팔았으면 어디에도 없다: 사무실 벽시계와 정각의 종, 뉴스로만 짐작한다
const clock = (t = S.elapsedTime) => (S.phone.noClock ? '--:--' : clockText(t));
function clockOff() { const off = !!S.phone.noClock; document.body.classList.toggle('no-clock', off); if (off) document.querySelectorAll('#log small').forEach((e) => { e.textContent = '--:--'; }); }

// ── 로그 · 토스트
// 오른쪽 아래 통합 피드: 뉴스·제보·체결·경고를 한 목록에 시간순(새 글이 위)으로. 줄마다 색 꼬리표, 위 버튼으로 종류만 거른다.
const FEED_TAG = { news: '뉴스', hint: '제보', order: '체결', sys: '경고', info: '안내' };   // 안내(수칙·출근)는 '전체'에서만 보인다
function feedAdd(k, cls, t, content) {
  const ul = $('log'), li = document.createElement('li');
  li.className = `k-${k} ${cls} fresh`; li.dataset.k = k;
  li.innerHTML = `<small>${clock(t)}</small><b class="tg">${FEED_TAG[k]}</b>`;
  li.append(typeof content === 'string' ? tt(content) : content);
  ul.prepend(li);
  tickFeed = { k, text: li.textContent.slice(li.firstChild.textContent.length + FEED_TAG[k].length) }; tick();
  if (mtab !== 'feed' && k !== 'info' && k !== 'order') { const b = document.querySelector('#mtabs [data-mt="feed"]'); b.classList.add('new'); if (cls === 'horror') b.classList.add('alert'); }
  while (ul.children.length > 80) ul.lastChild.remove();
  markFeed(k, cls === 'horror');
}
// 휴대폰 배치: 소식 칸이 접혀 있어도 최근 한 줄은 보이게 하고(안내가 뜨면 잠시 그것을), 아래 칸은 탭으로 바꾼다
let mtab = 'order', tickFeed = null, tickToast = '';
function tick() {
  const el = $('mticker'); if (el.classList.contains('odd') && !tickToast && (!tickFeed || tickFeed.k === 'info')) return;   // 저절로 쳐지는 글(ODD)이 떠 있는 동안 수칙 안내는 기다린다. 제보·체결·경고가 오면 그것이 먼저다
  el.className = tickToast ? 'k-toast' : tickFeed ? 'k-' + tickFeed.k : '';
  el.textContent = tickToast || (tickFeed ? `[${FEED_TAG[tickFeed.k]}] ${tickFeed.text}` : '');
}
function setMtab(t) {
  mtab = t; document.body.dataset.mt = t;
  document.querySelectorAll('#mtabs button').forEach((b) => { const on = b.dataset.mt === t; b.classList.toggle('on', on); if (on) b.classList.remove('new', 'alert'); });
}
function log(tag, text) { feedAdd(tag === 'hint' ? 'hint' : tag === 'info' ? 'info' : tag === 'news' || tag === 'horror' ? 'news' : 'sys', tag, S.elapsedTime, text); }
const sysLog = (text, cls = 'sys') => feedAdd('sys', cls, S.elapsedTime, text);
function setFeed(f) {
  feedF = f; $('feed').dataset.f = f;
  document.querySelectorAll('.ftabs button').forEach((b) => { const on = b.dataset.f === f; b.classList.toggle('on', on); if (on) b.classList.remove('new', 'alert'); });
}
// 거르는 중이면 가려진 종류의 버튼에 새 글 표시 (경고·공포는 빨갛게)
function markFeed(k, alert) { const fk = k === 'news' ? 'hint' : k; if (feedF === 'all' || feedF === fk) return; const b = document.querySelector(`.ftabs [data-f="${fk}"]`); if (b) { b.classList.add('new'); if (alert) b.classList.add('alert'); } }
const TOAST_SEC = 4; // 안내 줄은 이만큼 뒤에 저절로 지운다
let toastTimer = 0;
const toast = (t) => {
  t = tt(t); tickToast = S.mode === 'trade' ? t : ''; tick();
  $('status').textContent = S.mode === 'trade' ? t : ''; $('h-toast').textContent = t; // 3D 화면의 안내가 거래 화면까지 따라오지 않게
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('status').textContent = ''; $('h-toast').textContent = ''; tickToast = ''; tick(); }, TOAST_SEC * 1000);
};

// ── 모드 전환 (2D 거래 ↔ 3D 사무실 ↔ 은신)
// 문구멍: 사무실에서 문을 클릭하면 렌즈 너머로 그쪽 복도를 본다. 클릭·ESC·SPACE·E·C로 나온다. 문이 열리면 저절로 빠진다.
const OFFICE_HELP = '모니터 클릭 / SPACE: 거래 · 작은 모니터 클릭 / C: CCTV · 사물함 클릭 / E: 은신 · 문 클릭: 문구멍 · 마우스: 주변 보기';
const TOUCH_HELP = '화면을 밀어 둘러보기 · 문 터치: 문구멍 · 사물함 터치: 은신';
const officeHelp = () => (isTouch() ? TOUCH_HELP : OFFICE_HELP);
function setPeep(side) {
  if (side && (S.mode !== 'office' || office.doorAngle(side) > 0.3)) return; // 손잡이 덜컥(약 0.05)은 열림이 아니다
  if (side === peepSide) return;
  if (side) dropCall();
  peepSide = side; office.setPeep(side); sfx.typeKey(); // 문구멍 덮개 딸깍
  hoverTip(lastHover); // 이름표를 문구멍 안/밖에 맞게 바로 바꾼다
  $('h-help').textContent = side ? `문구멍 · ${side === 'L' ? '왼쪽' : '오른쪽'} 복도${isTouch() ? '' : ' — 클릭 / ESC: 돌아가기 · F: 이 문 잠그기 · E: 은신'}` : officeHelp();
  touchBar();
}
function setMode(m) {
  const prev = S.mode;
  if (prev === 'office' && m !== 'office' && playing()) dropCall();   // 자리를 뜨면 수화기를 내려놓는다
  if (peepSide) { peepSide = null; office.setPeep(null); }
  if ((prev === 'trade' && m === 'office') || (prev === 'office' && m === 'trade')) { crtBurst(150, zoomScreen(m === 'trade')); sfx.staticBurst(); } else stopZoom();
  if (m !== 'trade') { oddClear(); closeMenu(); }
  S.mode = m; document.body.dataset.mode = m;
  if (m !== 'office') hoverTip(null);
  if (m === 'cctv' && prev !== 'cctv') { crtBurst(150); sfx.staticBurst(); }
  const is3d = m === 'office' || m === 'hide' || m === 'jumpscare' || m === 'cctv';
  const showThree = is3d || m === 'title';
  $('trade').style.display = showThree ? 'none' : 'grid';
  $('three').classList.toggle('on', showThree);
  $('hud').style.display = m === 'title' ? 'none' : '';
  office.setTitleView(m === 'title'); titleMode(m === 'title');
  $('cctv').style.display = m === 'cctv' ? 'block' : 'none'; $('gl').classList.toggle('cctv', m === 'cctv');
  setBend();
  office.setCctv(m === 'cctv' ? cctvSide : null); setCamLabel();
  $('h-help').textContent = m === 'cctv' ? '1·2 / ←→: 카메라 전환 · F: 보고 있는 쪽 문 잠그기 · C: CCTV 닫기 · SPACE: 거래 화면 · E: 은신'
    : m === 'hide' ? 'Ctrl 누르고 있기: 몸 숙이기' : officeHelp();
  touchBar();
  if (showThree) { resize3d(); office.setHide(m === 'hide'); }
  if (m !== 'jumpscare') sfx.turnBack(m === 'hide');   // 사물함 안에서는 돌아서 있다(덮치는 장면은 보고 있던 쪽 그대로)
  if (m === 'trade') { forceChart = true; renderTrade(true); setTimeout(firstTerms, ZOOM_MS + 100); }   // 모니터로 다가가는 그림이 끝난 뒤에
}
// 거래 화면 ↔ 사무실: 책상 위 모니터로 다가가고 물러난다. 규칙과 단축키는 setMode에서 바로 바뀌고 그림만 ZOOM_MS 동안 따라온다.
// 두 화면을 같은 곡선으로 함께 키우고 줄여서, 사무실 모니터 유리와 거래 화면이 처음부터 끝까지 포개진다
const ZOOM_MS = 200;
let zooms = [];
function stopZoom() { for (const a of zooms) a.cancel(); zooms = []; document.body.classList.remove('zooming'); }
function zoomScreen(into) {
  const b = document.body.classList; stopZoom();
  if (!office || b.contains('lowfx') || isPhone() || !$('gl').animate || still.matches) return false;
  const [x, y, w, h] = office.screenRect(!into), at = (px, py, sx, sy) => ({ transformOrigin: '0 0', transform: `translate(${px * 100}%,${py * 100}%) scale(${sx},${sy})` });   // 셋 다 화면을 꽉 채우므로 %로 적는다(px는 uiZ가 걸린 것과 아닌 것이 어긋난다)
  const full = at(0, 0, 1, 1), small = at(x, y, w, h), near = at(-x / w, -y / h, 1 / w, 1 / h);
  b.add('zooming');
  small.opacity = 0; full.opacity = 1; const seen = { opacity: 1, offset: into ? 0.15 : 0.7 };   // 모니터에 포개진 순간 사무실 모니터의 작은 화면과 자연스럽게 바뀐다
  zooms = [['trade', small, full, seen], ['bezel', small, { ...at(-0.0035, -0.0035, 1.007, 1.007), opacity: 1 }, seen], ['gl', at(0, 0, 1, 1), near]].map(([id, a, z, mid]) => $(id).animate((into ? [a, mid, z] : [z, mid, a]).filter(Boolean), { duration: ZOOM_MS, easing: into ? 'cubic-bezier(.25,.6,.3,1)' : 'cubic-bezier(.3,.4,.3,1)' }));
  // 틀의 끝 모습은 평소의 scale(1.007)과 같은 자리를 왼쪽 위 기준으로 적은 것이다. 비워 두면 기준점이 가운데로 옮겨 가며 움직이는 동안 거래 화면과 어긋난다
  const mine = zooms; mine[0].onfinish = () => { if (zooms === mine) { b.remove('zooming'); setBend(); } };
  return true;
}
function setCamLabel() {
  $('cc-name').textContent = cctvSide === 'L' ? 'CAM 1 · 왼쪽 복도' : 'CAM 2 · 오른쪽 복도';
  document.querySelectorAll('#cctv [data-cam]').forEach((b) => { b.classList.toggle('on', b.dataset.cam === cctvSide); b.classList.toggle('dead', b.dataset.cam === S.phone.camOff); });
  document.body.classList.toggle('cam-dead', camDead());
}
function setCam(side) { if (S.mode !== 'cctv' || S.paused || side === cctvSide) return; cctvSide = side; office.setCctv(side); setCamLabel(); crtBurst(120); sfx.staticBurst(); }
const camDead = () => S.mode === 'cctv' && cctvSide === S.phone.camOff;   // 전화의 대가로 꺼진 카메라를 보고 있다
function toggleCctv() {
  if (!playing() || S.paused || S.hiding) return;
  if (S.mode === 'cctv') setMode(cctvFrom);
  else if (S.mode === 'trade' || S.mode === 'office') { cctvFrom = S.mode; setMode('cctv'); }
}
let redrawTill = 0;   // 크기나 화질을 바꾸면 3D 그림이 지워진다: 일시정지 중에도 이때까지는 다시 그린다
const resize3d = () => { if (!office) return; office.setSize(innerWidth, innerHeight, quality.scale); redrawTill = performance.now() + 200; };

// ── 2D 거래 화면
// 선택 종목에 맞춰 레버리지 선택지를 다시 만든다 (종목별 최대 배율)
function syncLev() {
  const mx = maxLevOf(sel), opts = [1, 2, 3, 5].filter((x) => x <= mx);
  if (!opts.includes(mx)) opts.push(mx);
  if (!opts.includes(lev())) $('lev').value = opts.filter((x) => x <= lev()).pop() || 1;
  $('levs').innerHTML = opts.map((x) => `<button class="seg lv" data-lev="${x}">${x}x</button>`).join('');
  $('levs').title = `이 종목 최대 ${mx}배 · 빌린 돈에 이자 매초 ${(CFG.LEV_INTEREST * 100).toFixed(2)}% · 배율이 높을수록 청산(전액 손실)이 쉬워집니다`;
  markLev();
}
const markLev = () => document.querySelectorAll('#levs .lv').forEach((b) => b.classList.toggle('on', Number(b.dataset.lev) === lev()));
function buildList() {
  syncLev();
  $('stocks').innerHTML = STOCKS.map((s) => `
    <div class="stock ${s.special ? 'sp' : ''} ${s.sym === sel ? 'sel' : ''}" data-sym="${s.sym}">
      <div class="nm"><span>${s.name} <i class="ptag" id="pt-${s.sym}"></i></span>${s.risky ? `<span class="tag ${s.special ? 'sp' : ''}">고변동</span>` : ''}</div>
      <div class="kd">${s.kind}</div>
      <div class="pr"><span id="p-${s.sym}"></span><span id="c-${s.sym}"></span></div></div>`).join('');
  updateList();
}
function updateList() {
  const m = S.market;
  for (const s of STOCKS) {
    const p = $('p-' + s.sym), c = $('c-' + s.sym), h = m.holdings[s.sym], pt = $('pt-' + s.sym);
    pt.textContent = h.qty ? `롱 ${fe(h.qty)}` : h.sq ? `숏 ${fe(h.sq)}` : ''; pt.className = 'ptag ' + (h.qty ? 'long' : h.sq ? 'short' : '');
    if (!m.listed[s.sym]) { p.textContent = '상장 대기'; c.textContent = '03:00'; continue; }
    const pct = (m.prices[s.sym] / m.ref[s.sym] - 1) * 100;
    p.textContent = fe(m.prices[s.sym]);
    c.textContent = (pct >= 0 ? '+' : '') + pct.toFixed(2) + '%';
    c.className = pct >= 0 ? 'up' : 'dn';
  }
}
function renderTrade(force) {
  const m = S.market;
  $('clock').textContent = clock();
  const stg = $('stage-tag'); stg.textContent = `STAGE ${S.stage || 1}/${CFG.STAGE.COUNT}${S.hunt ? ' · 사냥' : ''}`; stg.classList.toggle('hunt', !!S.hunt);
  $('assets').textContent = fe(totalAssets(m)) + '원';
  $('cash').textContent = fe(m.cash) + '원';
  const gc = (m.cash / CFG.GOAL_CASH) * 100;   // 마감 판정은 현금 기준
  $('goalbar').style.width = Math.min(100, gc) + '%'; $('goalv').textContent = gc.toFixed(1) + '%';
  $('goal-left').textContent = m.cash >= CFG.GOAL_CASH ? '· 달성! 현금 유지' : `${isPhone() ? '목표까지' : '· 부족'} ${fe(Math.ceil((CFG.GOAL_CASH - m.cash) / 1e4))}만 원`;   // 칸이 좁아 만 원 단위로 줄인다
  const left = Math.max(0, CFG.GAME_SECONDS - S.elapsedTime);
  $('timebar').style.width = (S.elapsedTime / CFG.GAME_SECONDS) * 100 + '%';
  $('clock-left').textContent = `· ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')} 남음`;
  $('clock-left').classList.toggle('urgent', left < 60);
  const hint = $('chint'), hush = muteLeft();   // 침묵 약속은 차트 아래 안내 줄에(60초나 이어지므로 가격을 가리는 경고 막대에 두지 않는다). 휴대폰은 주문 버튼과 포지션 칸
  hint.classList.toggle('still', !!hush); if (!hint.classList.contains('odd')) hint.textContent = hush ? `침묵 ${hush}초 · 새로 주문하면 약속이 깨지고 그것이 온다` : HINT;
  const liqRisk = nearestLiq(), wb = $('warnbar'); // 경고 막대는 파산·청산(돈)만. 노크는 차트 테두리(body.door-near)와 소리로 알린다
  wb.style.display = S.mon.doomed || liqRisk ? 'block' : 'none';
  if (S.mon.doomed) wb.textContent = '☠ 전 재산을 잃었습니다 — 퉁퉁퉁사후르가 문을 부수고 있습니다!';
  else if (liqRisk) wb.textContent = `⚠ 청산 임박: ${liqRisk.sym} — 청산가까지 ${(liqRisk.d * 100).toFixed(1)}% (현재가 ${fe(m.prices[liqRisk.sym])} / 청산가 ${fe(liqPrice(m, liqRisk.sym))})`;
  const cd = hideCooldownLeft(S);
  $('btn-hide').innerHTML = cd > 0 ? `은신 대기 ${Math.ceil(cd)}s` : '은신 <kbd>E</kbd>';
  $('btn-hide').disabled = cd > 0;

  const st = STOCKS.find((x) => x.sym === sel), h = m.holdings[sel], listed = m.listed[sel], price = m.prices[sel];
  const pct = (price / m.ref[sel] - 1) * 100, c = pct >= 0 ? 'up' : 'dn';
  $('phead').innerHTML = `<span class="name" style="${st.special ? 'color:#A855F7' : ''}">${st.name}</span>` +
    `<span class="price ${c}">${listed ? fe(price) : '-'}</span><span class="${c}">${listed ? (pct >= 0 ? '+' : '') + pct.toFixed(2) + '%' : '상장 전'}</span>` + posBadge(m, sel);
  renderTicket(); renderPositions();
  updateList(); renderOrders();
  if (force || forceChart || m.tickN !== lastTick) {
    lastTick = m.tickN; forceChart = false;
    redrawChart();
  }
}
// ── 주문 티켓: 먼저 [롱]/[숏]을 고르고, 그 안에서 진입/청산을 고른다 (보유 상태로 자동 전환하지 않는다)
//   롱: 매수(진입) / 매도(청산) · 숏: 공매도(진입) / 환매(청산)
function action() { return side === 'long' ? (act === 'open' ? 'buy' : 'sell') : (act === 'open' ? 'short' : 'cover'); }
const opening = (a) => a === 'buy' || a === 'short';
function setSide(s, a = 'open') {
  side = s; act = a; mean = null;
  $('tab-long').classList.toggle('on', s === 'long'); $('tab-short').classList.toggle('on', s === 'short');
  $('act-open').classList.toggle('on', a === 'open'); $('act-close').classList.toggle('on', a === 'close');
  renderTicket();
}
const WHAT = {
  buy: () => '<b>롱 진입</b> — 가격이 <b class="up">오르면</b> 이익',
  sell: (h) => `<b>보유 롱 ${fe(h.qty)}주 매도</b> (롱 청산)`,
  short: () => '<b>숏(공매도) 진입</b> — 가격이 <b class="dn">내리면</b> 이익',
  cover: (h) => `<b>보유 숏 ${fe(h.sq)}주 환매</b> (숏 청산)`,
};
// 방금 누른 배율이나 주문 방식의 뜻: 티켓 맨 위 한 줄이 방향 설명 대신 이것을 보여 준다(방향을 바꾸면 돌아간다). 휴대폰에는 그 줄이 없어 처음 누를 때 한 번씩만 소식 줄에 띄운다
const MEAN = { lev: () => `${lev()}x — 손익 ${lev()}배, 청산가에 닿으면 전액 손실`, limit: () => '지정가 — 정한 가격에 닿으면 저절로 체결', market: () => '시장가 — 지금 가격에 바로 체결' };
let mean = null; const meant = new Set(['market']);
function explain(k) { mean = k; if (k && isPhone() && !meant.has(k)) { meant.add(k); toast(MEAN[k]()); } renderTicket(); }
const orderPrice = () => (otype === 'limit' ? Math.max(1, Math.floor(Number($('lprice').value) || 0)) : S.market.prices[sel]);
// 미리보기: 시장 상태를 얕게 복사해 같은 순수 함수로 주문을 모의 실행한다 (실제 상태는 그대로)
function simulate(a, qty, price) {
  const m = S.market;
  const c = { ...m, prices: { ...m.prices, [sel]: price }, holdings: Object.fromEntries(Object.entries(m.holdings).map(([k, h]) => [k, { ...h }])), fills: [], orders: [], seq: { ...m.seq } };
  const r = SIDES[a](c, sel, qty, lev());
  return { r, cash: c.cash, liq: liqPrice(c, sel) };
}
function renderTicket() {
  const m = S.market, h = m.holdings[sel], a = action(), listed = m.listed[sel], q = Math.floor(Number($('qty').value) || 0), price = orderPrice();
  $('t-what').innerHTML = mean ? MEAN[mean]().replace(/^\S+/, '<b>$&</b>') : WHAT[a](h); $('t-what').className = 'what ' + a;
  $('lev-row').classList.toggle('off', !opening(a));
  if (otype === 'market' && listed) $('lprice').value = m.prices[sel];
  const sim = listed && q > 0 ? simulate(a, q, price) : null;
  let rows;
  if (!listed) rows = [['상태', '상장 전 (03:00 상장)']];
  else if (!sim || !sim.r.ok) rows = [['주문 금액', fe(price * Math.max(0, q)) + '원'], ['', `<span class="err">${sim ? sim.r.msg : '수량을 입력하세요'}</span>`]];
  else {
    const dc = sim.cash - m.cash;
    rows = [['주문 금액', fe(sim.r.price * sim.r.qty) + '원'], [`수수료 ${(CFG.FEE_RATE * 100).toFixed(2)}%`, fe(sim.r.fee) + '원'],
      [dc < 0 ? '현금 사용' : '현금 회수', `<span class="${dc < 0 ? 'dn' : 'up'}">${dc < 0 ? '−' : '+'}${fe(Math.abs(dc))}원</span>`], ['체결 후 현금', fe(sim.cash) + '원']];
    if (sim.r.pnl != null) rows.push(['실현 손익', `<span class="${sim.r.pnl >= 0 ? 'up' : 'dn'}">${sim.r.pnl >= 0 ? '+' : ''}${fe(sim.r.pnl)}원</span>`]);
    if (opening(a) && sim.liq) rows.push(['청산가', `<span class="liq">${fe(sim.liq)}원 (${(Math.abs(sim.liq / price - 1) * 100).toFixed(1)}% ${a === 'buy' ? '하락' : '상승'} 시)</span>`]);
  }
  $('preview').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  const held = side === 'long' ? h.qty : h.sq;
  $('act-open').textContent = side === 'long' ? '매수 (진입)' : '공매도 (진입)';
  $('act-close').textContent = `${side === 'long' ? '매도' : '환매'} (청산${held ? ` · 보유 ${fe(held)}주` : ''})`;
  if (isPhone()) { $('act-open').textContent = side === 'long' ? '매수 진입' : '공매도 진입'; $('act-close').textContent = (side === 'long' ? '매도 ' : '환매 ') + (held ? `${fe(held)}주` : '청산'); }
  $('act-close').classList.toggle('has', held > 0);
  const sb = $('btn-submit'), still = muteLeft();   // 침묵 중에도 눌린다: 무슨 일이 생기는지 버튼에 그대로 적는다
  sb.className = 'submit ' + (still ? 'still' : a === 'buy' || a === 'cover' ? 'buy' : 'sell');
  $('btn-panic').textContent = still ? '약속을 깨고 전량 청산' : '⚠ 비상 전량 청산';
  sb.textContent = still ? `침묵 ${still}초 · 누르면 약속이 깨진다` : `${sel} ${fe(q)}주 ${LABEL[a]}${opening(a) && lev() > 1 ? ' ' + lev() + 'x' : ''} · ${otype === 'limit' ? '지정가 ' + fe(price) + '원' : '시장가'}`;
  sb.disabled = !!S.ending || S.hiding || !listed || q <= 0 || (otype === 'market' && !!sim && !sim.r.ok);   // 시장가로 체결될 수 없으면(현금 부족 등) 흐리게
  $('btn-panic').disabled = !!S.ending || S.hiding;
}
const HINT = $('chint').textContent;
const muteLeft = () => (S.phone.mute ? Math.max(1, Math.ceil(S.phone.mute - S.elapsedTime)) : 0);   // 전화로 약속한 침묵이 몇 초 남았나(없으면 0)
// 전화로 한 약속 가운데 돈이 걸린 것: 끝날 때까지 포지션 칸 아래에 보인다 [이름, 조건, 금액]
function promises() {
  const p = S.phone, P = CFG.PHONE, out = [];
  if (p.mute) out.push(['침묵', `${muteLeft()}초 동안 주문하지 않으면`, P.MUTE_PAY]); if (p.bet) out.push(['내기', '이번 방문을 넘기면', P.BET]);
  if (p.debt) out.push(['빚', S.elapsedTime < P.DUE ? clockText(P.DUE) + '에 가져간다' : '현금이 생기면 가져간다', -p.debt]); if (p.pawn) out.push(['담보', '다음 밤에서 뺀다', -p.pawn]);
  return out;
}
// 내 포지션: 종목별 손익과 즉시 청산 버튼 (내용이 바뀔 때만 다시 그린다)
let posKey = '';
function renderPositions() {
  const m = S.market; let tot = 0;
  const rows = STOCKS.filter((s) => m.holdings[s.sym].qty || m.holdings[s.sym].sq).map((s) => {
    const h = m.holdings[s.sym], long = h.qty > 0, p = m.prices[s.sym];
    const pl = long ? (p - avgPrice(m, s.sym)) * h.qty : shortPnl(m, s.sym), base = long ? avgPrice(m, s.sym) * h.qty : avgShortPrice(m, s.sym) * h.sq;
    tot += pl;
    return `<div class="posrow ${long ? 'long' : 'short'} ${s.sym === sel ? 'sel' : ''}" data-pos="${s.sym}">` +
      `<div class="pl1"><b>${s.sym}</b><span class="side">${long ? '▲ 롱' : '▼ 숏'} ${fe(long ? h.qty : h.sq)}주</span></div>` +
      `<div class="pl2"><span class="${pl >= 0 ? 'up' : 'dn'}">${pl >= 0 ? '+' : ''}${fe(pl)} (${pl >= 0 ? '+' : ''}${((pl / base) * 100).toFixed(1)}%)</span><button data-close="${s.sym}" title="시장가로 전량 청산">청산</button></div></div>`;
  });
  const owe = promises().map(([k, when, won]) => `<div class="posrow owe ${won > 0 ? 'due' : ''}"><div class="pl1"><b>${k}</b><span class="side">${when}</span></div><div class="pl2"><span class="${won > 0 ? 'up' : 'dn'}">${won > 0 ? '+' : '-'}${fe(Math.abs(won))}원</span></div></div>`).join('');
  const html = (rows.join('') || '<div class="empty">보유 포지션이 없습니다</div>') + owe;
  if (html !== posKey) { posKey = html; $('positions').innerHTML = html; }
  $('mt-pos').className = tot >= 0 ? 'up' : 'dn'; $('mt-pos').textContent = rows.length ? `${tot >= 0 ? '+' : ''}${fe(tot)}` : '';
  $('pos-total').innerHTML = rows.length ? `<span class="${tot >= 0 ? 'up' : 'dn'}">${tot >= 0 ? '+' : ''}${fe(tot)}</span>` : '';
}
function closePos(sym) {
  if (!canTrade()) return;
  const h = S.market.holdings[sym], a = h.qty > 0 ? 'sell' : 'cover', q = h.qty || h.sq; if (!q) return;
  const r = SIDES[a](S.market, sym, q, 1);
  sfx.blip(r.ok ? 'sell' : 'err');
  toast(r.ok ? `[청산] ${sym} ${LABEL[a]} ${fe(r.qty)}주 @ ${fe(r.price)} · 손익 ${r.pnl >= 0 ? '+' : ''}${fe(r.pnl)}원` : r.msg); if (r.ok) noise();
  renderTrade(true);
}
// 청산 경고: 청산가까지 LIQ_WARN 이내로 다가오면 한 번 경고(로그·소리), 멀어지면 다시 무장
const liqWarned = {};
function nearestLiq() {
  let best = null;
  for (const st of STOCKS) { const d = liqDistance(S.market, st.sym); if (d <= CFG.LIQ_WARN && (!best || d < best.d)) best = { sym: st.sym, d }; }
  return best;
}
function checkLiq() {
  for (const st of STOCKS) {
    const d = liqDistance(S.market, st.sym);
    if (d <= CFG.LIQ_WARN && !liqWarned[st.sym]) {
      liqWarned[st.sym] = true; sysLog(`[청산 경고] ${st.sym} 청산가까지 ${(d * 100).toFixed(1)}% — 곧 전액 손실! 청산가 ${fe(liqPrice(S.market, st.sym))}`, 'horror');
      sfx.warnSound(); crtShake(250); toast(`⚠ ${st.sym} 청산 임박 (${(d * 100).toFixed(1)}%)`);
    } else if (d > CFG.LIQ_WARN * 1.5) liqWarned[st.sym] = false;
  }
}
// 현재 포지션 배지: 롱/숏, 수량, 진입가, 실질 배율, 평가손익. 실질 배율 = 지금 굴리는 금액 ÷ 지금 남은 내 돈: 산 값으로 재면 이자가 쌓일수록 값과 상관없이 커지다가 음수가 된다
const levNow = (v, own) => (own > 0 ? Math.min(99, v / own) : 99);
function posBadge(m, sym) {
  const h = m.holdings[sym], p = m.prices[sym];
  if (h.qty) {
    const V = h.qty * p, lv = levNow(V, V - h.debt), pl = (p - avgPrice(m, sym)) * h.qty;
    return `<span class="pos long">▲ 롱(매수) 보유 ${fe(h.qty)}주 · 평균 ${fe(avgPrice(m, sym))}${h.debt ? ` · ${lv.toFixed(1)}x` : ''} · <b class="${pl >= 0 ? 'up' : 'dn'}">${pl >= 0 ? '+' : ''}${fe(pl)}</b></span>`;
  }
  if (h.sq) {
    const V = h.sq * p, lv = h.sl < h.sm * CFG.SHORT_MARGIN * 0.99 ? levNow(V * CFG.SHORT_MARGIN, h.sl + h.sm - V) : 1, pl = shortPnl(m, sym);
    return `<span class="pos short">▼ 숏(공매도) ${fe(h.sq)}주 · 진입 ${fe(avgShortPrice(m, sym))}${lv > 1.05 ? ` · ${lv.toFixed(1)}x` : ''} · <b class="${pl >= 0 ? 'up' : 'dn'}">${pl >= 0 ? '+' : ''}${fe(pl)}</b></span>`;
  }
  return '<span class="pos none">포지션 없음</span>';
}
const liqNote = new WeakMap(); // 체결 → 레버리지 청산가 안내
const SIDE_KO = { buy: '매수(롱)', sell: '매도(롱 청산)', short: '공매도(숏)', cover: '환매(숏 청산)' };
// 주문·체결 목록: 대기 중 지정가(취소 버튼) + 최근 체결. 바뀐 경우에만 다시 그린다.
function renderOrders() {
  const m = S.market, orders = m.orders || [], fills = m.fills || [];
  const key = orders.map((o) => o.id).join(',') + '|' + fills.length + '|' + (fills.at(-1)?.t ?? '');
  $('fee-total').textContent = m.fees ? `수수료 누적 ${fe(m.fees)}원` : '';
  if (key === ordKey && fills.at(-1) === ordLast) return;   // 체결 기록은 80개까지라 개수만으로는 같은 초에 난 새 체결을 놓친다
  ordKey = key; ordLast = fills.at(-1);
  // 대기 중 지정가는 피드 위에 고정(취소 버튼), 새 체결은 통합 피드에 한 줄씩 추가
  $('log-pend').innerHTML = orders.map((o) => `<li class="pend s-${o.side}">⏳ 지정 ${SIDE_KO[o.side]} ${o.sym} ${fe(o.qty)}주 @ ${fe(o.limit)}${o.lev > 1 && (o.side === 'buy' || o.side === 'short') ? ` · ${o.lev}x` : ''} <button data-cancel="${o.id}">취소</button></li>`).join('');
  for (const f of fills.slice(-25)) {
    if (fillSeen.has(f)) continue;
    fillSeen.add(f);
    const sp = document.createElement('span'); sp.className = `s-${f.side}`;
    sp.innerHTML = `${SIDE_KO[f.side]} ${f.sym} ${fe(f.qty)}주 @ ${fe(f.price)} · 수수료 ${fe(f.fee)}${f.how === 'limit' ? ' <em>지정가</em>' : ''}${liqNote.get(f) || ''}`;
    feedAdd('order', '', f.t, sp);
  }
}
function chartOverlay(m, sym) {
  const h = m.holdings[sym];
  return { avg: h.qty ? avgPrice(m, sym) : h.sq ? avgShortPrice(m, sym) : 0, posSide: h.qty ? 'long' : 'short', liq: liqPrice(m, sym),
    orders: (m.orders || []).filter((o) => o.sym === sym), marks: (S.marks || []).filter((k) => k.sym === sym), fills: (m.fills || []).filter((f) => f.sym === sym), seq: (m.seq && m.seq[sym]) || 0, hoverY };
}
function redrawChart() { const st = STOCKS.find((x) => x.sym === sel); drawChart($('chart'), S.market.candles[sel], S.market.cur[sel], !!st.special, { ...chartOverlay(S.market, sel), touch: isTouch() }); }
// 문 잠그기(F): CCTV·문구멍으로 보고 있는 쪽 문만 잠글 수 있다. 성공 여부(괴물이 그쪽인지)는 알려 주지 않는다
function tryLock() {
  if (!playing() || S.paused || S.mode === 'hide') return;
  const side = peepSide || (S.mode === 'cctv' ? cctvSide : null);
  if (!side) { toast(isTouch() ? 'CCTV나 문구멍으로 잠글 문 쪽을 먼저 보세요' : 'CCTV나 문구멍으로 잠글 문 쪽을 보고 있을 때 F'); return; }
  if (!peepSide && camDead()) { toast('꺼진 카메라로는 문을 잠글 수 없다. 문구멍으로 봐야 한다.'); sfx.blip('err'); return; }
  const r = lockDoor(S, side);
  if (!r.ok) { if (r.msg) toast(r.msg); sfx.blip('err'); return; }
  sfx.doorLock(); toast(`${side === 'L' ? '왼쪽' : '오른쪽'} 문을 잠갔다 (${CFG.LOCK.SECONDS}초)`); lockLabel();
}
function lockLabel() {
  const ls = lockedSide(S), cd = lockCooldownLeft(S), b = $('cc-lock');
  b.textContent = ls ? `${ls === 'L' ? '왼쪽' : '오른쪽'} 문 잠김 ${Math.ceil(S.lockUntil - S.elapsedTime)}s` : cd > 0 ? `잠금 대기 ${Math.ceil(cd)}s` : tt('이쪽 문 잠그기 [F]');
  b.disabled = cd > 0 || camDead();
  const tb = TB('lock'); tb.textContent = ls ? `잠김 ${Math.ceil(S.lockUntil - S.elapsedTime)}s` : cd > 0 ? `잠금 ${Math.ceil(cd)}s` : '문 잠그기'; tb.disabled = cd > 0; // 좁은 버튼에 맞춘 짧은 글
}
// 터치 버튼줄: 지금 화면에서 할 수 있는 것만 보인다 (거래 화면은 위쪽 #top .acts를 아래로 내려 쓴다)
const TB = (k) => document.querySelector(`[data-tb="${k}"]`);
function touchBar() {
  const m = S.mode, peep = !!peepSide, show = { trade: !peep && (m === 'office' || m === 'cctv'), back: peep, lock: peep, cctv: !peep && (m === 'office' || m === 'cctv'), hide: m === 'office' || m === 'cctv', crouch: m === 'hide', pause: true };
  document.body.classList.toggle('peep', peep);
  for (const k in show) TB(k).hidden = !show[k];
  $('btn-call').hidden = S.phone.phase !== 'ring' || m !== 'office' && m !== 'cctv';   // 버튼줄 밖에 띄운다: 벨이 울리고 끊길 때 은신 버튼이 밀리지 않게
  TB('cctv').textContent = m === 'cctv' ? 'CCTV 닫기' : 'CCTV';
}
function renderHud() {
  lockLabel();
  { const c = hideCooldownLeft(S), b = TB('hide'); b.textContent = c > 0 ? `은신 ${Math.ceil(c)}s` : '은신'; b.disabled = c > 0; }
  const m = S.market;
  const left = Math.max(0, CFG.GAME_SECONDS - S.elapsedTime);
  $('h-clock').textContent = S.phone.noClock ? `S${S.stage || 1} --:--` : `S${S.stage || 1} ` + clockText(S.elapsedTime) + ` · ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')} 남음`;
  $('h-assets').textContent = '현금 ' + fe(m.cash) + '원';
  { // 3D 화면에서도 지금 숨을 수 있는지·잠글 수 있는지 보이게
    const hc = hideCooldownLeft(S), lc = lockCooldownLeft(S), ls = lockedSide(S);
    const lockKey = S.mode === 'cctv' || peepSide ? tt('[F]') : isTouch() ? '(CCTV·문구멍)' : '(CCTV·문구멍에서 F)'; // F는 보고 있는 문만 잠근다
    $('h-stat').innerHTML = `<span class="${S.hiding || hc > 0 ? 'wait' : 'ok'}">${S.hiding ? '은신 중' : hc > 0 ? `은신 대기 ${Math.ceil(hc)}s` : tt('은신 가능 [E]')}</span><span class="${ls || lc > 0 ? 'wait' : 'ok'}">${ls ? `${ls === 'L' ? '왼쪽' : '오른쪽'} 문 잠김 ${Math.ceil(S.lockUntil - S.elapsedTime)}s` : lc > 0 ? `잠금 대기 ${Math.ceil(lc)}s` : `잠금 가능 ${lockKey}`}</span>` + (S.phone.mute ? `<span class="wait">침묵 ${muteLeft()}s</span>` : '') + (S.phone.bet ? `<span class="wait">내기 +${fe(CFG.PHONE.BET / 1e4)}만 원</span>` : '') + (S.phone.debt ? `<span class="wait">빚 ${fe(S.phone.debt / 1e4)}만 원${S.elapsedTime < CFG.PHONE.DUE ? ' ' + clockText(CFG.PHONE.DUE) : ''}</span>` : '');
  }
  $('h-hide').textContent = S.mon.lockerBurst ? '' : S.hiding && S.mon.heard ? '…들켰다. 발소리가 사물함으로 온다' : S.hiding ? peekHint() || '은신 중…' : ''; // 남은 시간은 보여 주지 않는다: 언제 나가는지 모르는 채 숨소리·심장 소리로 견딘다
  const cd = hideCooldownLeft(S);
  $('cc-time').textContent = clock();
  office.updateScreen(drawMini, doorNear() ? '#FF4040' : '#00E676');
}
// 사무실 큰 CRT 모니터에 비치는 축소판 거래 화면(512×360): 상단 지표 · 종목 목록 · 선택 종목 캔들 · 주문 패널. 3D 화면에서 0.25초마다 다시 그린다.
function drawMini(g, W, H) {
  const m = S.market, UPc = '#00E676', DNc = '#FF4040', DIMc = '#7d9f8a', AMB = '#dd9c33';
  g.fillStyle = '#040906'; g.fillRect(0, 0, W, H);
  const r = profitRate(m), cd = hideCooldownLeft(S);
  g.fillStyle = '#256b45'; g.fillRect(0, 44, W, 2); g.fillRect(112, 46, 2, H); g.fillRect(W - 128, 46, 2, H);
  [[`STAGE ${S.stage || 1}/${CFG.STAGE.COUNT}`, clock(), '#c2dccb'], ['총자산', fe(totalAssets(m)), '#c2dccb'], ['현금', fe(m.cash), '#c2dccb'],
    ['수익률', (r >= 0 ? '+' : '') + r.toFixed(2) + '%', r >= 0 ? UPc : DNc], ['목표', goalRate(m).toFixed(1) + '%', '#FFB000']].forEach(([a, b, c], i) => {
    const x = 10 + i * 100; g.fillStyle = AMB; g.font = '11px sans-serif'; g.fillText(a, x, 16); g.fillStyle = c; g.font = '15px Dot, monospace'; g.fillText(b, x, 36);
  });
  g.fillStyle = '#FFB000'; g.fillRect(410, 40, Math.min(1, goalRate(m) / 100) * 92, 3);
  const LW = 112;
  STOCKS.forEach((s, i) => {
    const y = 50 + i * 56, on = s.sym === sel;
    if (on) { g.fillStyle = '#0e2c1b'; g.fillRect(0, y, LW, 52); g.fillStyle = '#FFB000'; g.fillRect(0, y, 3, 52); }
    g.fillStyle = s.special ? '#A855F7' : '#c2dccb'; g.font = '12px Dot, sans-serif'; g.fillText(s.name, 8, y + 17);
    if (!m.listed[s.sym]) { g.fillStyle = DIMc; g.font = '11px sans-serif'; g.fillText('상장 대기 03:00', 8, y + 40); return; }
    const pct = (m.prices[s.sym] / m.ref[s.sym] - 1) * 100;
    g.font = '12px Dot, monospace'; g.fillStyle = '#c2dccb'; g.fillText(fe(m.prices[s.sym]), 8, y + 40);
    g.fillStyle = pct >= 0 ? UPc : DNc; g.textAlign = 'right'; g.fillText((pct >= 0 ? '+' : '') + pct.toFixed(2) + '%', LW - 6, y + 40); g.textAlign = 'left';
  });
  const CX = LW + 6, CW = W - LW - 6 - 130, st = STOCKS.find((x) => x.sym === sel);
  const pct = m.listed[sel] ? (m.prices[sel] / m.ref[sel] - 1) * 100 : 0;
  g.fillStyle = '#c2dccb'; g.font = '14px Dot, sans-serif'; g.fillText(st.name, CX + 4, 66);
  g.fillStyle = pct >= 0 ? UPc : DNc; g.font = '17px Dot, monospace'; g.fillText(m.listed[sel] ? fe(m.prices[sel]) : '—', CX + 10 + g.measureText(st.name).width * 1.25, 66);
  const cur = m.cur[sel], list = (cur && cur.n > 0 ? m.candles[sel].concat([cur]) : m.candles[sel]).slice(-36);
  const top = 78, ph = H - top - 60, vh = 40;
  g.strokeStyle = '#173d28'; g.lineWidth = 1;
  for (let k = 0; k <= 4; k++) { const y = top + (ph * k) / 4 + 0.5; g.beginPath(); g.moveTo(CX, y); g.lineTo(CX + CW, y); g.stroke(); }
  if (list.length) {
    let hi = -Infinity, lo = Infinity, vmax = 1;
    for (const c of list) { hi = Math.max(hi, c.h); lo = Math.min(lo, c.l); vmax = Math.max(vmax, c.v); }
    if (hi === lo) { hi += 1; lo -= 1; }
    const y = (v) => top + ((hi - v) / (hi - lo)) * ph, bw = CW / 36;
    list.forEach((c, k) => {
      const x = CX + k * bw + bw / 2, col = st.special ? '#A855F7' : c.c >= c.o ? UPc : DNc;
      g.strokeStyle = g.fillStyle = col; g.beginPath(); g.moveTo(Math.round(x) + 0.5, y(c.h)); g.lineTo(Math.round(x) + 0.5, y(c.l)); g.stroke();
      const a = y(Math.max(c.o, c.c)), b = y(Math.min(c.o, c.c)); g.fillRect(Math.round(x - bw * 0.35), a, Math.max(1, Math.round(bw * 0.7)), Math.max(1, b - a));
      const vv = (c.v / vmax) * vh; g.globalAlpha = 0.6; g.fillRect(Math.round(x - bw * 0.35), H - 8 - vv, Math.max(1, Math.round(bw * 0.7)), vv); g.globalAlpha = 1;
    });
  } else { g.fillStyle = DIMc; g.font = '13px sans-serif'; g.fillText('상장 대기 중…', CX + 10, top + 30); }
  const RX = W - 126;
  g.fillStyle = '#0d6b3c'; g.fillRect(RX + 6, 54, 56, 22); g.fillStyle = '#08150d'; g.fillRect(RX + 64, 54, 56, 22);
  g.font = 'bold 12px sans-serif'; g.textAlign = 'center'; g.fillStyle = '#eafff0'; g.fillText('매수', RX + 34, 70); g.fillStyle = '#ff9a9a'; g.fillText('매도', RX + 92, 70);
  const h = m.holdings[sel], pos = h.qty ? `롱 ${fe(h.qty)}주` : h.sq ? `숏 ${fe(h.sq)}주` : '포지션 없음';
  g.fillStyle = '#c2dccb'; g.font = '11px sans-serif'; g.fillText(pos, RX + 63, 100);
  g.fillStyle = '#0f5a32'; g.fillRect(RX + 6, 112, 114, 30); g.fillStyle = '#eafff0'; g.font = 'bold 12px sans-serif'; g.fillText(st.name.split(' ')[0] + ' 매수', RX + 63, 132);
  g.fillStyle = '#3a1414'; g.fillRect(RX + 6, 150, 114, 22); g.fillStyle = '#ff7a7a'; g.font = '11px sans-serif'; g.fillText('⚠ 비상 전량 청산', RX + 63, 165);
  g.fillStyle = cd > 0 ? '#FFB000' : '#5fe39a'; g.font = 'bold 12px monospace'; g.fillText(cd > 0 ? `은신 대기 ${Math.ceil(cd)}s` : '은신 가능', RX + 63, 196);
  g.textAlign = 'left';
  for (let y = 0; y < H; y += 3) { g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, y, W, 1); } // 브라운관 주사선
}

// ── 행동
// 새 주문이 받아들여질 때마다: 침묵을 약속한 동안이면 약속이 깨진다
function noise() { if (!breakMute(S)) return; sysLog('[전화] 약속을 어겼다. 그것이 곧장 온다.', 'horror'); toast('약속을 어겼다. 그것이 온다'); sfx.dread(); crtShake(300); }
function trade(kind) {
  if (!canTrade()) return;
  if (otype === 'limit') { placeOrder(kind, $('lprice').value); return; }
  const r = SIDES[kind](S.market, sel, $('qty').value, lev());
  sfx.blip(r.ok ? (kind === 'buy' || kind === 'short' ? 'buy' : 'sell') : 'err');
  if (r.ok && (kind === 'buy' || kind === 'short') && (sel === 'HELIX' || sel === 'TUNG')) crtShake(200);
  toast(r.ok ? `[시장가] ${LABEL[kind]}${(kind === 'buy' || kind === 'short') && lev() > 1 ? ' ' + lev() + 'x' : ''} 체결: ${sel} ${fe(r.qty)}주 @ ${fe(r.price)} · 수수료 ${fe(r.fee)}원` + (r.pnl != null ? ` (손익 ${r.pnl >= 0 ? '+' : ''}${fe(r.pnl)})` : '') : r.msg);
  if (r.ok && (kind === 'buy' || kind === 'short') && lev() >= 3) {
    const d = liqDistance(S.market, sel); // 청산가는 따로 경고하지 않고 그 체결 줄에 붙인다
    liqNote.set(S.market.fills.at(-1), ` · <b class="liq">${lev()}x 청산가 ${fe(liqPrice(S.market, sel))} (${(d * 100).toFixed(1)}%)</b>`);
  }
  if (r.ok) noise();
  renderTrade(true);
}
// 지정가 주문 (하단 지정가 입력 또는 차트 클릭 메뉴에서)
function placeOrder(kind, price) {
  if (!canTrade()) return;
  const r = placeLimit(S.market, sel, kind, $('qty').value, price, lev());
  sfx.blip(r.ok ? (r.immediate ? 'fill' : 'order') : 'err');
  if (!r.ok) toast(r.msg);
  else if (r.immediate) toast(`[지정가] ${LABEL[kind]} 즉시 체결: ${sel} ${fe(r.qty)}주 @ ${fe(r.price)} · 수수료 ${fe(r.fee)}원 (이미 지정가보다 유리한 가격)`);
  else toast(`[지정가] ${LABEL[kind]} 주문 접수: ${sel} ${fe(r.order.qty)}주 @ ${fe(r.order.limit)}원 — 가격이 닿으면 체결됩니다`);
  if (r.ok) noise();
  renderTrade(true);
}
function setOtype(t) {
  otype = t; $('ot-mkt').classList.toggle('on', t === 'market'); $('ot-lmt').classList.toggle('on', t === 'limit');
  $('lprice').disabled = t !== 'limit'; document.querySelectorAll('[data-step="lprice"],#lp-now').forEach((b) => { b.disabled = t !== 'limit'; });
  if (t === 'limit') { $('lprice').value = S.market.prices[sel]; if (!isTouch()) { $('lprice').focus(); $('lprice').select(); } } // 터치에서는 자판이 저절로 올라오지 않게
  renderTicket();
}
function submit() { trade(action()); }
function closeMenu() { $('cmenu').classList.add('hidden'); }
// 문 앞 노크 시작(진짜 도착과 가짜 노크 공통): 글·소리가 같아 거래 화면만으로는 구분할 수 없다
const knock = (side) => office.jolt(side, sfx.knock(side));   // 노크 소리와 문짝의 떨림은 늘 함께: 진짜와 가짜가 똑같다
function doorThreat(side) {
  sysLog('[경고] 누군가 문을 두드린다! 지금 숨으면 들킨다. 문고리가 돌면 사물함(E). 아무도 없는 노크일 수도 있다.', 'horror');
  sfx.call(); knock(side); crtShake(250); timers.knock = knockGap();
}
// 걸어오던 괴물이 문 앞에 멈춰 섰거나, 더는 보고 있지 않다: 미뤄 둔 노크를 시작한다. 그사이 숨었으면 노크 없이 곧장 들어온다(events.js의 heard)
function doorArrive() { const side = doorWait; doorWait = null; if (S.mon.pos >= 3 && !S.hiding && !S.mon.burstAt) { doorThreat(side); firstKnockTip(); if (beforeHush(S, 2.2)) timers.last = true; } }   // 정적 직전에 닿았으면 이 노크가 마지막 노크다
function lockRattle(side) { lockWait = null; sysLog(`[잠금] ${side === 'L' ? '왼쪽' : '오른쪽'} 문고리가 덜컥거리다 멈췄다… 발소리가 멀어진다.`); office.jolt(side, sfx.rattle(side)); }
const knockGap = () => CFG.MON.KNOCK_GAP[0] + Math.random() * (CFG.MON.KNOCK_GAP[1] - CFG.MON.KNOCK_GAP[0]);
function tryHide() {
  if (!playing() || S.paused || S.mode === 'hide') return;
  const fooled = fakeActive(S), r = startHide(S);
  if (!r.ok) { if (r.msg) toast(r.msg); return; }
  if (fooled) rec().fooled++;
  hidWalk = !!doorWait; peekSeen = false;   // 지난번에 들여다보기로 죽었으면 남아 있다: 그대로 두면 다음에 무사히 나오기만 해도 안내가 영영 꺼진다
  sfx.hideSound(); setMode('hide'); toast(''); // 숨었으니 "지금 숨어라" 같은 지난 안내를 지운다
}
// ── 한밤중의 전화: 규칙은 events.js, 말은 config.js CALLS. 거래 화면에서는 벨소리와 소식 한 줄뿐이고, 받으려면 사무실로 가야 한다
function answer() {
  if (!playing() || S.paused || S.hiding || S.phone.phase !== 'ring') return;
  if (peepSide) setPeep(null); if (S.mode !== 'office') setMode('office');
  if (!answerPhone(S)) return;
  rec().calls = (rec().calls || 0) + 1; sfx.phoneStop(); sfx.handset(true); timers.voice = 0.6; timers.said = false; toast(''); touchBar(); hoverTip(lastHover);
}
const SORRY = '"…괜찮아요. 다들 그랬어요."';   // 47번의 부탁을 거절했다
function dropCall() { if (!hangUp(S)) return; sfx.phoneStop(); sfx.handset(false); sysLog(S.phone.offer === 'kind' ? `[전화] ${SORRY} 수화기를 내려놓았다.` : '[전화] 수화기를 내려놓았다.'); hoverTip(lastHover); }
function accept() {
  if (!playing() || S.paused) return; const r = takeOffer(S), P = CFG.PHONE; if (!r) return; hoverTip(lastHover);
  rec().deals = (rec().deals || 0) + 1; sfx.phoneStop(); sfx.handset(false);
  // 받아들인 뒤: [소식 한 줄, 안내, 소리]. 들어온 돈은 두 글의 앞에 붙는다
  const deal = {
    loan: [`${clockText(P.DUE)}에 ${fe(P.REPAY)}원을 가져간다.`, ''], pawn: [`오늘을 넘기면 다음 밤은 ${fe(P.PAWN_BACK)}원 적게 시작한다.`, '다음 밤에서 뺀다'],
    bet: [`약속했다. 그것이 곧장 온다. 숨어서 넘기면 현금 ${fe(P.BET)}원을 받는다.`, '그것이 오고 있다', sfx.dread], mute: [`약속했다. ${P.MUTE}초 동안 새로 주문하지 않으면 현금 ${fe(P.MUTE_PAY)}원을 받는다.`, `지금부터 ${P.MUTE}초 동안 주문하지 마라`, sfx.shush],
    clock: ['화면의 시각이 모두 사라졌다. 사무실 벽시계만 남았다.', '화면의 시각이 사라졌다', sfx.clockStop], warp: ['사물함 문이 휘었다. 그것이 들어올 때마다 틈을 들여다본다.', '사물함 문이 휘었다', sfx.bend],
    next: ['약속했다. 다음 한 번은 옆 사무실로 간다.', '다음 한 번은 옆 사무실로 간다', () => sfx.whisper(0.5)], kind: [`47번에게 ${fe(P.KIND)}원을 빌려주었다. "…고마워요."`, `현금 -${fe(P.KIND)}원`],
  }[r.offer];
  if (deal) { const [line, say, sound] = deal, got = r.cash > 0 ? `현금 +${fe(r.cash)}원` : ''; sysLog(`[전화] ${got ? `현금 ${fe(r.cash)}원이 들어왔다. ` : ''}${line}`, r.offer === 'bet' ? 'horror' : 'sys'); toast([got, say].filter(Boolean).join(' · ')); if (got) sfx.blip('fill'); if (sound) sound(); clockOff(); office.setWarp(!!S.phone.warp); }
  else if (r.offer === 'news') { const s = `${clockText(r.at)}, ${r.sym} ${r.up ? '상승' : '하락'}. 틀림없다.`; feedAdd('hint', 'hint', S.elapsedTime, '[전화] ' + s); toast(s); sfx.lightsOut(); }
  else { const n = r.side === 'L' ? '왼쪽 복도 CCTV(CAM 1)' : '오른쪽 복도 CCTV(CAM 2)'; sysLog(`[전화] 약속했다. 아침까지 ${n}가 꺼져 있다.`); toast(`${n}가 꺼졌다`); office.setDead(r.side); sfx.signalLost(); }
}
const SAY_CPS = 16;   // 말이 쳐지는 빠르기(초당 글자)
let callKey = '';
function placeCall() {
  const p = S.phone, on = playing() && S.mode === 'office' && p.phase === 'call'; document.body.classList.toggle('calling', on); $('call').classList.toggle('hidden', !on); if (!on) return;
  const [say, note, yes = '받아들인다'] = CALLS[p.offer], br = NO_DEAL.includes(p.offer), t = S.elapsedTime - (p.until - (br ? CFG.PHONE.BREATH : CFG.PHONE.OFFER)), n = Math.min(say.length, Math.floor(t * SAY_CPS)), left = br ? '' : Math.ceil(p.until - S.elapsedTime) + '초', key = p.offer + n + left;
  if (key === callKey) return; callKey = key;   // 바뀐 때만 고쳐 쓴다
  $('ca-say').textContent = say.slice(0, n); $('ca-note').textContent = n < say.length ? '' : note; $('ca-left').textContent = left; $('ca-yes').hidden = br; $('ca-yes').textContent = tt(yes + ' [1]');
}
// 숙이기(사물함 안): Ctrl이나 터치 버튼을 누르고 있는 동안. 판정은 events.js(S.crouch)
let crouchHeld = false, peekSeen = false;   // peekSeen: 이번 은신에서 들여다보기를 겪고 있다
const PEEK_KEY = 'blackmarket-v2-peek';     // '1' = 들여다보기를 한 번 넘겼다: 큰 안내를 더 띄우지 않는다
function setCrouch(v) { crouchHeld = v; TB('crouch').classList.toggle('on', v); }
function peekHint() { // 처음 겪는 들여다보기에서만: 괴물이 멈춰 선 순간부터 숙이라고 알린다
  const m = S.mon, t = S.elapsedTime; if (!m.peekAt) return '';
  peekSeen = true; try { if (localStorage.getItem(PEEK_KEY)) return ''; } catch { /* 무시 */ }
  if (t < m.peekAt - 1.2 || t >= m.peekEnd) return '';
  return S.crouch ? '아직 떼지 마라. 발이 보인다' : isTouch() ? '숙이기 버튼을 누르고 있어라' : 'Ctrl을 누르고 있어라';
}
const isCtrl = (e) => e.code === 'ControlLeft' || e.code === 'ControlRight';
addEventListener('keydown', (e) => {
  if (!S || !playing() || S.paused) return;
  if (isCtrl(e)) { setCrouch(true); if (S.hiding) e.preventDefault(); return; }
  if (S.hiding && e.ctrlKey) { e.preventDefault(); if (e.code !== 'Escape') e.stopImmediatePropagation(); }   // 숙인 채 다른 키를 눌러도 브라우저 단축키가 열리지 않게
}, true);
addEventListener('keyup', (e) => { if (isCtrl(e) && !(S && S.paused)) setCrouch(false); }, true);   // 일시정지 중에 뗀 것은 무시: 다시 시작하자마자 들키지 않게, 다음에 눌렀다 뗄 때까지 숙인 채로 둔다
addEventListener('wheel', (e) => { if (e.ctrlKey && S && S.hiding) e.preventDefault(); }, { passive: false });   // Ctrl+휠 확대 막기
function toggleLook() {
  if (!playing() || S.paused) return;
  if (S.mode === 'trade') setMode('office'); else if (S.mode === 'office' || S.mode === 'cctv') setMode('trade');
}
function pause(v, box = 'pause') {   // box: 멈춘 동안 띄우는 창
  if (!playing()) return;
  S.paused = v; $(box).classList.toggle('hidden', !v); sfx.suspendAudio(v); if (box === 'pause') tapePause(v);
  if (v) { hoverTip(null); if (document.activeElement) document.activeElement.blur(); } // 사무실 이름표가 일시정지 창 위에 남지 않게, 멈춘 동안 친 숫자가 뒤의 수량 칸에 들어가지 않게
  // 은신 중에는 저장하지 않으므로(saveGame) 버튼 문구로 알린다: 이전 저장이 있으면 그대로 남는다
  $('btn-menu').textContent = S.hiding ? '메인 메뉴로 (은신 중 · 저장 안 됨)' : '메인 메뉴로 (진행 상황 저장)';
  if (!v) lastFrame = performance.now();
}
// ── 거래 용어 안내(롱·숏, 레버리지, 지정가): 거래 화면을 처음 열 때 한 번 저절로 뜨고, 그 뒤로는 ? 버튼으로 본다. 떠 있는 동안은 일시정지다
const TERMS_KEY = 'blackmarket-v2-terms';   // '1' = 한 번 봤다
let termsSeen = false, termsAt = 0;
const termsOpen = () => !$('terms').classList.contains('hidden');
function openTerms(open) {
  if (open ? !canTrade() : performance.now() - termsAt < 400) return;   // 막 뜬 것을 SPACE를 잇달아 누르다 놓치지 않게
  pause(open, 'terms');
  if (open) { termsAt = performance.now(); $('terms').firstElementChild.scrollTop = 0; } else { termsSeen = true; try { localStorage.setItem(TERMS_KEY, '1'); } catch { /* 무시 */ } }
}
function firstTerms() {   // 한 단계라도 깨 본 사람과 이미 본 사람에게는 띄우지 않는다. 문 앞에 누가 와 있으면 다음에 거래 화면을 열 때로 미룬다
  if (S.mode !== 'trade' || termsSeen || bestStage() || doorNear()) return;
  try { if (localStorage.getItem(TERMS_KEY)) return; } catch { /* 무시 */ }
  openTerms(true);
}
function toggleMute(v = !sfx.isMuted()) { sfx.setMuted(v); soundLabels(); saveSound(); }
function toggleMusic(v = !sfx.isMusicMuted()) { sfx.setMusicMuted(v); soundLabels(); saveSound(); }
function soundLabels() {
  const fx = sfx.isMuted() ? '효과음 켜기 [M]' : '효과음 끄기 [M]', bg = sfx.isMusicMuted() ? '배경음악 켜기 [B]' : '배경음악 끄기 [B]';
  $('btn-mute').textContent = $('btn-mute-t').textContent = tt(fx); $('btn-music').textContent = $('btn-music-t').textContent = tt(bg);
}
const fullLabel = () => { for (const id of ['btn-full', 'btn-full-t']) $(id).textContent = isFull() ? '전체 화면 끄기' : '전체 화면 켜기'; };
for (const id of ['btn-full', 'btn-full-t']) { $(id).hidden = !canFull; $(id).onclick = () => setFull(!isFull()); }
// 소리 설정은 다음 접속에도 유지
function saveSound() { try { localStorage.setItem('bm_sound', JSON.stringify({ fx: sfx.isMuted(), bg: sfx.isMusicMuted(), fxv: sfx.fxVolume(), bgv: sfx.musicVolume() })); } catch { /* 저장 불가 환경 무시 */ } }
// 음량 슬라이더(0~100%): 타이틀 설정과 일시정지 화면 두 곳을 같은 값으로 맞춘다. 슬라이더를 움직이면 그 소리의 음소거는 풀린다
function volLabels() {
  const fx = Math.round(sfx.fxVolume() * 100), bg = Math.round(sfx.musicVolume() * 100);
  $('vol-fx').value = $('vol-fx-t').value = fx; $('vol-bg').value = $('vol-bg-t').value = bg;
  for (const id of ['vol-fx', 'vol-fx-t', 'vol-bg', 'vol-bg-t']) $(id).style.setProperty('--v', `${$(id).value}%`);   // 비디오 메뉴의 음량 막대: 여기까지 칸이 찬다
  document.querySelectorAll('.vn').forEach((el) => { el.value = el.dataset.v === 'fx' ? fx : bg; });
}
function setVol(kind, pct) {
  if (kind === 'fx') { sfx.setFxVolume(pct / 100); if (sfx.isMuted()) sfx.setMuted(false); }
  else { sfx.setMusicVolume(pct / 100); if (sfx.isMusicMuted()) sfx.setMusicMuted(false); }
  volLabels(); soundLabels(); saveSound();
}
for (const id of ['vol-fx', 'vol-fx-t', 'vol-bg', 'vol-bg-t']) $(id).oninput = (e) => setVol(id.startsWith('vol-fx') ? 'fx' : 'bg', Number(e.target.value));
// 숫자 칸: 입력 중에는 건드리지 않고, Enter·포커스 이동(change) 때 0~100 정수로 맞춰 적용. 비우거나 잘못 쓰면 원래 값으로 되돌린다
document.querySelectorAll('.vn').forEach((el) => {
  el.onchange = () => { const n = Math.round(Number(el.value)); if (el.value.trim() === '' || !Number.isFinite(n)) volLabels(); else setVol(el.dataset.v, Math.min(100, Math.max(0, n))); };
  el.onkeydown = (e) => { if (e.key === 'Enter') el.blur(); };
});
sfx.setFxVolume(CFG.SOUND.DEFAULT_VOLUME); sfx.setMusicVolume(CFG.SOUND.DEFAULT_VOLUME); // 저장된 설정이 없거나 읽지 못하면 기본 음량
try {
  const v = JSON.parse(localStorage.getItem('bm_sound') || '{}'); sfx.setMuted(!!v.fx); sfx.setMusicMuted(!!v.bg);
  if (v.fxv != null) sfx.setFxVolume(v.fxv); if (v.bgv != null) sfx.setMusicVolume(v.bgv);
} catch { /* 무시 */ }
volLabels();

// ── 시작 · 종료
const SAVE_KEY = 'blackmarket-v2-save';
const hasSave = () => { try { return !!localStorage.getItem(SAVE_KEY); } catch { return false; } };
const clearSave = () => { try { localStorage.removeItem(SAVE_KEY); } catch { /* 무시 */ } };
let lastSave = 0;
function saveGame() { // 은신 중에는 저장하지 않는다 (복원 시 상태 꼬임 방지)
  if (!playing() || S.hiding) return;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ ...S, mode: 'trade', paused: false })); } catch { /* 무시 */ }
}
function loadSave() { try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { return null; } }
addEventListener('beforeunload', saveGame);

function start(loaded, stage = 1, perks = {}, carry = {}) {
  const again = !loaded && S.mode === 'end' && (S.stage || 1) === stage, last = S;   // 같은 밤에 다시 도전: 테이프를 되감는다
  if (S.mode === 'end') sfx.cutFx();   // 지난 밤의 종소리·비명 꼬리를 새 밤까지 끌고 오지 않게
  stopVisit(); dropPaper();
  sfx.initAudio(); sfx.startSound(); office.setFpsCap(quality.fps);
  if (!loaded) clearSave();
  if (loaded) { loaded.stage = loaded.stage || 1; loaded.hunt = !!loaded.hunt; loaded.perks = loaded.perks || {}; loaded.stolen = loaded.stolen || 0; }
  if (loaded) { for (const h of Object.values(loaded.market.holdings)) { h.sq = h.sq || 0; h.sm = h.sm || 0; h.sl = h.sl || h.sm; h.debt = h.debt || 0; } loaded.mon = loaded.mon || newMon(); if (!loaded.phone) { loaded.phone = newPhone(); loaded.phone.n = loaded.phone.at.filter((t) => t <= loaded.elapsedTime).length; } loaded.phone = { ...newPhone(), ...loaded.phone }; loaded.heard = loaded.heard || []; loaded.owe = loaded.owe || 0; const lm = loaded.market; lm.orders = lm.orders || []; lm.fills = lm.fills || []; lm.seq = lm.seq || Object.fromEntries(STOCKS.map((x) => [x.sym, lm.candles[x.sym].length])); lm.fees = lm.fees || 0; loaded.nextMonTick = loaded.nextMonTick || Math.floor(loaded.elapsedTime) + 1;
    if (!loaded.news) { loaded.news = buildNews(); const i = loaded.news.findIndex((n) => n.t > loaded.elapsedTime); loaded.newsIdx = i < 0 ? loaded.news.length : i; } } // 예전 저장: 남은 뉴스를 새로 만든다
  office.reset();
  S = loaded || createState(Math.random, stage, perks, carry); cctvSide = 'L'; lastTick = -1; jumpT = 0; timers = { drum: 2, knock: 3, step: 2 }; doorWait = lockWait = null;
  tickFeed = null; setMtab('order'); oddClear(); office.setTraces(S.stage || 1); office.setMess((S.rec && S.rec.mess) || ''); office.setDead(S.phone.camOff); office.setWarp(!!S.phone.warp); if (S.phone.fast) office.addTally(); callKey = '';
  $('log').innerHTML = ''; $('log-pend').innerHTML = ''; clockOff(); fillSeen = new WeakSet();
  for (const id of ['title', 'end', 'pause', 'terms']) $(id).classList.add('hidden');
  $('flash').style.transition = 'none'; $('flash').style.opacity = 0; document.body.classList.remove('shaking');
  $('hud').style.display = ''; $('h-hide').textContent = ''; $('h-toast').textContent = ''; $('status').textContent = '';
  for (const k in liqWarned) delete liqWarned[k]; sel = 'ORION'; $('lev').value = 1; ordKey = ''; posKey = ''; hoverY = null; closeMenu(); setFeed('all'); setSide('long'); setOtype('market'); $('lprice').value = ''; buildList(); setMode('office');
  feedAdd('info', 'info', S.elapsedTime, loaded ? `[${clock()}] STAGE ${S.stage}: 저장된 지점부터 이어서 진행합니다.` : S.stage > 1 ? `[00:00] STAGE ${S.stage}/${CFG.STAGE.COUNT}. 새 밤이 시작됐다. 현금 ${fe(S.market.cash)}원. 오늘 밤은 퉁퉁퉁사후르가 더 자주, 더 빨리 온다.` : `[00:00] ${lastNight() ? '다시 출근했다' : '첫 출근'}. 가운데 모니터를 클릭(SPACE)해 거래를 시작하세요.`);
  if (!loaded || S.elapsedTime < 1) { S.last = lastNight(); if (!S.last || S.stage > 1) feedAdd('info', 'info', S.elapsedTime, TRACES.log[(S.stage || 1) - 1]); }   // 전임자가 남긴 단말기 기록. 어젯밤에 실패했으면 '마지막 접속'은 47번이 아니라 나다(odd에서 보인다)
  const own = perkText(S.perks); if (own) sysLog(`[보상] ${own}`); if (S.owe) sysLog(`[전화] 어젯밤 담보로 잡힌 ${fe(S.owe)}원이 빠져 있다.`);
  toast('가운데 모니터를 클릭하면 거래 화면, 작은 모니터(C)는 CCTV입니다.');
  if (again) { sfx.rewind(FX.TAPE.REW); tapeRewind(last.elapsedTime, last.phone.noClock ? null : clockText, stage, CFG.STAGE.COUNT); } else if (!loaded) { sfx.tapeIn(); tapePlay(stage, CFG.STAGE.COUNT); }
  if (loaded) pause(true); // 이어하기는 일시정지로 시작: 괴물이 문 앞에 있어도 화면을 파악하고 ESC로 재개
}
// 보상 목록 문자열: "두꺼운 사물함 2 · 비자금 1"
const PERKS = CFG.REWARD.PERKS;
const perkText = (p) => Object.entries(p || {}).filter(([, n]) => n > 0).map(([k, n]) => `${PERKS[k].name}${PERKS[k].max > 1 ? ' ' + n : ''}`).join(' · ');
// 엔딩 뒤 '다시 출근하기'가 시작할 스테이지: 클리어면 다음 단계, 최종 클리어면 1단계, 실패면 같은 단계 재도전
// 보상: 클리어하면 초과 현금에 비례해 picksLeft개를 골라 nextPerks에 더한다. 실패면 이번 스테이지를 시작할 때의 보상 그대로.
const LAST_KEY = 'blackmarket-v2-last';   // 어젯밤이 어떻게 끝났나 { at 언제, by 왜(events.js causeOf), gap 모자란 돈 }. 다음 밤의 단말기에 남아 있고, 그 단계를 넘기면 지운다
function keepLast() { const by = causeOf(S); try { if (by) localStorage.setItem(LAST_KEY, JSON.stringify({ at: S.elapsedTime, by, gap: won(Math.max(0, CFG.GOAL_CASH - S.market.cash), Math.ceil) })); else localStorage.removeItem(LAST_KEY); } catch { /* 무시 */ } }
function lastNight() { try { const r = JSON.parse(localStorage.getItem(LAST_KEY)); return r && TRACES.cause[r.by] && r.at > 0 ? r : null; } catch { return null; } }
const lastText = (s, r) => fill(s, { at: clockText(r.at), by: fill(TRACES.cause[r.by], r) });
let nextStage = 1, nextPerks = {}, nextCarry = {}, picksLeft = 0;   // nextCarry: 전화가 다음 밤까지 가져가는 것(events.js createState의 carry)
// 2단계 이상이면 그 스테이지의 00:00을 저장해 둔다 (새로고침·메인 메뉴 후 '이어하기'로 계속). 보상을 고를 때마다 다시 저장.
function saveNextStage() { if (nextStage > 1) try { localStorage.setItem(SAVE_KEY, JSON.stringify({ ...createState(Math.random, nextStage, nextPerks, nextCarry), mode: 'trade' })); } catch { /* 무시 */ } }
function onEnding(kind) {
  clearSave(); oddClear(); keepLast();
  const cur = S.stage || 1;
  nextStage = kind === 'CLEAR' ? cur + 1 : kind === 'GOOD' ? 1 : cur;
  nextPerks = kind === 'GOOD' ? {} : { ...S.perks };
  nextCarry = kind === 'GOOD' ? {} : { owe: kind === 'CLEAR' ? S.phone.pawn : S.owe, heard: S.heard };   // 담보는 넘긴 밤에만 잡힌다. 실패하면 이 밤을 시작할 때 그대로
  picksLeft = kind === 'CLEAR' ? rewardPicks(S.market.cash) : 0;
  saveNextStage();
  $('flash').style.transition = 'none';
  if (kind === 'BAD') {
    setMode('jumpscare'); office.startJump(!!S.mon.lockerBurst); jumpT = 0; sfx.scream(office.jumpHits.at(-1));
    $('hud').style.display = 'none'; $('flash').style.opacity = 1; document.body.classList.add('shaking');
  } else if (kind === 'GOOD' || kind === 'CLEAR') {
    const win = () => { sfx.winSound(); showSecret(kind === 'GOOD' ? SECRETS.length - 1 : cur - 1); };
    if (S.phone.repaid) { sfx.repaid(S.mon.side || 'L'); showDoc(REPAID.tag, REPAID.title, REPAID.src, REPAID.lines, win); } else win();   // 47번이 모자란 돈을 갚으러 왔다: 그 봉투부터 본다
  }
  else { sfx.loseSound(); showEnding(); }
}
// 괴물의 비밀: 클리어하면 엔딩 카드 전에 비밀 문서 한 장을 보여 준다. 문단은 차례로 나타난다. then: 닫으면 이어서 할 일
let docThen = null;
function showSecret(i) { const s = SECRETS[Math.min(i, SECRETS.length - 1)]; showDoc(`[ 괴물의 비밀 ${i + 1} / ${SECRETS.length} ]`, s.title, '회수한 문서: ' + s.src, s.lines, showEnding); sfx.staticBurst(); }
function showDoc(tag, title, src, lines, then) {
  const d = 0.5, gap = 1.1; docThen = then;
  $('sc-tag').textContent = tag; $('sc-title').textContent = title; $('sc-src').textContent = src;
  $('sc-body').innerHTML = lines.map((t, k) => `<p style="animation-delay:${(d + k * gap).toFixed(2)}s">${t}</p>`).join('');
  $('btn-sc-ok').style.animationDelay = (d + lines.length * gap).toFixed(2) + 's';
  document.body.classList.remove('shaking'); $('secret').classList.remove('hidden'); S.mode = 'end';
}
const secretOpen = () => !$('secret').classList.contains('hidden');
function closeSecret() { $('secret').classList.add('hidden'); void $('secret').offsetWidth; sfx.blip('order'); docThen(); }   // offsetWidth: 이어서 다른 문서가 떠도 처음부터 차례로 나타나게
$('btn-sc-ok').onclick = closeSecret;
function showEnding() {
  const k = S.ending, m = S.market, sg = S.stage || 1, N = CFG.STAGE.COUNT; tapeStop();
  const T = {
    CLEAR: [`STAGE ${sg} CLEAR`, '생존', 'good', `06:00. 현금 2,000만 원을 지키고 아침을 맞았다. 하지만 계약은 끝나지 않았다. 오늘 밤 다시 출근한다.`],
    GOOD: ['GOOD ENDING', '탈출', 'good', `06:00. ${N}번째 밤까지 살아남았다. 마지막 장부를 덮고 사무실 문을 열자, 북소리가 영영 멀어졌다.`],
    NORMAL: ['NORMAL ENDING', '계약 실패', 'normal', '06:00. 목표 금액에 닿지 못했다. 손등이 검게 그을린 나뭇결처럼 갈라진다. 북소리가 이번엔 당신의 가슴에서 울린다. 이제 다음 트레이더의 문을 두드릴 차례다.'],
    BAD: ['BAD ENDING', '희생', 'bad', '퉁퉁퉁사후르가 문을 열고 들어왔다. 노크 소리가 멈췄다. 장부의 당신 이름 옆에 붉은 글씨가 찍혔다. 「손실 처리」'],
  }[k];
  const end = ' 장부의 당신 이름 옆에 붉은 글씨가 찍혔다. 「손실 처리」', why = {   // 왜 죽었는지, 다음에는 어떻게 할지
    doomed: ['전 재산을 잃은 순간, 복도의 북소리가 멈췄다. 빈 계좌만 남은 당신을 퉁퉁퉁사후르가 찾아왔다.', ''],
    peek: ['사물함 틈으로 그것과 눈이 마주쳤다.' + end, `발소리가 사물함 앞에서 멈추면 ${isTouch() ? '숙이기 버튼' : 'Ctrl'}을 누르고 있으세요. 아래 틈에서 발이 사라진 뒤에 떼야 합니다.`],
    early: [`${hidWalk ? '그것이 문 앞으로 걸어오는 동안' : '노크가 멈추기 전에'} 사물함에 들어갔다. 그것은 철문 닫히는 소리를 들었다.` + end, `${hidWalk ? '다가오는 모습이 보여도 바로 숨지 마세요.' : '노크가 들리는 동안에는 숨지 마세요.'} 노크가 멈추고 문고리가 돌아간 뒤에 숨어야 합니다.`],
    again: ['사물함에서 나온 지 얼마 되지 않았다. 다시 숨기도 전에 문이 열렸다.' + end, `한 번 숨고 나오면 ${hideCooldown(S)}초 동안 다시 숨을 수 없습니다. 가짜 노크인지 문구멍이나 CCTV로 먼저 확인하세요.`],
    late: ['문고리가 돌아갔지만 숨지 못했다. 문이 벌컥 열리고 그것이 달려들었다.' + end, `문고리 소리가 나면 ${handleSec(S).toFixed(1)}초 안에 사물함에 숨으세요.`],
  }[causeOf(S)];
  if (why) T[3] = why[0];
  $('end-tip').textContent = why ? why[1] : '';
  document.body.classList.remove('shaking');
  $('end').firstElementChild.className = 'card end-' + T[2];
  $('end-tag').textContent = T[0]; $('end-title').textContent = T[1]; $('end-desc').textContent = T[3];
  $('btn-restart').classList.toggle('go', k === 'CLEAR' || k === 'GOOD'); // 성공 뒤 다음 단계는 초록
  $('btn-restart').textContent = k === 'CLEAR' ? `다음 스테이지 (${sg + 1}/${N}단계)` : k === 'GOOD' ? '1단계부터 다시 출근하기' : sg > 1 ? `${sg}단계 다시 도전` : '다시 출근하기';
  const rc = rec(), ta = Math.round(totalAssets(m));
  $('end-stats').innerHTML = [['스테이지', `${sg} / ${N}`]]
    .concat(k === 'BAD' ? [['도달 시각', clockText(S.elapsedTime)]] : [])      // 살아남으면 항상 06:00
    .concat([['최종 현금', fe(m.cash) + '원']])
    .concat(ta !== Math.round(m.cash) ? [['총자산', fe(ta) + '원']] : [])       // 마감 전에 다 팔았으면 현금과 같다
    .concat([['목표 달성률', goalRate(m).toFixed(1) + '%'], ['괴물이 가져간 현금', fe(S.stolen || 0) + '원'],
      ['괴물', `문 앞 ${rc.door}회 · 숨어서 넘김 ${rc.hid}회 · 잠가서 돌려보냄 ${rc.locks}회`],
      ['가짜 노크', rc.fakes ? `${rc.fakes}회 (속아서 숨음 ${rc.fooled}회)` : '없음'],
      ...(rc.calls ? [['전화', `${rc.calls}번 받음 · 제안 ${rc.deals || 0}번 받아들임`]] : []),
      ['청산한 거래', m.closed ? `${m.closed}회 중 ${m.wins || 0}회 이익` : '없음']])
    .concat(m.cash < CFG.GOAL_CASH ? [['목표까지 부족', fe(Math.ceil((CFG.GOAL_CASH - m.cash) / 1e4)) + '만 원']] : [])
    .map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('');
  renderReward();
  $('end').classList.remove('hidden');
  $('three').classList.remove('on'); $('trade').style.display = 'grid'; S.mode = 'end';
  saveBest(k); renderTrade(true);
  dropPaper(); $('end').firstElementChild.scrollTop = 0; press = printPaper(S);
}
// 블랙마켓 조간(paper.js): 엔딩 카드가 먼저 뜨고, 그 뒤 한 프레임에 한 걸음씩 사진을 찍고 인쇄해서 떨어뜨린다. 카드는 인쇄를 기다리지 않는다.
// 찍은 그림(canvas)을 바로 보여 주고 내보낼 파일은 다 떨어진 뒤에 만든다: 느린 기기의 브라우저는 파일 만들기를 몇 초씩 미룬다. 파일이 되면 같은 자리를 img로 바꾼다(길게 눌러 저장할 수 있게)
let press = null, issue = null;   // press: 인쇄 중인 신문(next()가 다음 걸음) · issue: 내보낼 수 있는 신문 { file, text, url }
const sheet = $('paper').firstElementChild;
function dropPaper() { press = null; zoomPaper(false); if (issue) URL.revokeObjectURL(issue.url); issue = null; $('paper').classList.remove('in'); $('paper').replaceChildren(sheet); sheet.removeAttribute('src'); $('pp-btns').classList.add('hidden'); $('pp-msg').textContent = ''; }
function* printPaper(of) {
  yield; yield;   // 엔딩 카드가 화면에 나온 다음
  let n = 1, half = null; try { n = JSON.parse(localStorage.getItem(BEST_KEY)).plays || 1; } catch { /* 기록이 없으면 창간호 */ }
  const st = story(of, n), here = site(), ext = isTouch() ? 'jpeg' : 'png', name = `블랙마켓 조간 제${n}호.${ext.replace('e', '')}`, type = 'image/' + ext;   // 휴대폰은 JPEG: 느린 기기에서 몇 배 빨리 되고 보내기도 가볍다. 대화창에 붙여 넣기(PC)는 PNG만 된다
  if (st.photo) try { half = develop(office.snap(st.photo.side, st.photo.pos, 1184, 808), st.photo.zoom); } catch { /* 사진 없이 낸다 */ }
  yield;
  const cv = yield* print(st, half, here), w = sendWays(new File(['.'], name, { type }));
  sheet.alt = `${st.head.join(' ')}. ${st.sub.join('. ')}`; $('paper').append(cv); $('paper').classList.add('in'); sfx.newspaper();
  for (const k in w) Object.assign($('pp-' + k), { hidden: !w[k], disabled: true }); $('pp-btns').classList.remove('hidden');
  for (const t = performance.now(); performance.now() - t < 400;) yield;   // 떨어지는 동안에는 파일을 만들지 않는다
  cv.toBlob((b) => {
    if (!b || !cv.isConnected) return;   // 그새 다시 출근했다
    issue = { file: new File([b], name, { type }), url: URL.createObjectURL(b), text: st.head.join(' ') + (here ? ` https://${here}/` : '') };
    sheet.src = issue.url; sheet.decode().catch(() => {}).then(() => cv.remove()); for (const k in w) $('pp-' + k).disabled = false;
    if (!w.share && !w.copy && !w.save) $('pp-msg').textContent = isTouch() ? '그림을 길게 눌러 저장하거나 화면을 캡처하세요.' : '신문을 마우스 오른쪽 버튼으로 누르면 저장하거나 복사할 수 있습니다.';
  }, type);
}
for (const k of ['share', 'copy', 'save']) $('pp-' + k).onclick = () => { if (issue) { sfx.blip('order'); sendFile(k, issue.file, issue.text).then((m) => { $('pp-msg').textContent = m; }); } };
// 신문을 누르면 크게 본다(작은 화면에서는 기사가 잘다)
const zoomed = () => !$('pview').classList.contains('hidden');
function zoomPaper(on) { if (on && !issue) return; $('pview').classList.toggle('hidden', !on); if (on) { $('pview').firstElementChild.src = issue.url; $('pview').scrollTo((1e4), 0); $('pview').scrollLeft /= 2; } }
$('paper').onclick = () => zoomPaper(true); $('pview').onclick = () => zoomPaper(false);
// 클리어 화면의 보상 선택: 초과 현금 500만 원마다 1개. 다 고르기 전에는 다음 스테이지 버튼을 잠근다.
// 보상 버튼에 다음 단계 기준 '지금 → 고르면' 값을 보여 준다
function perkVal(k, perks) {
  const st = { stage: Math.min(CFG.STAGE.COUNT, (S.stage || 1) + 1), perks };
  return { cash: () => fe((CFG.START_CASH + (perks.cash || 0) * PERKS.cash.cash - (nextCarry.owe || 0)) / 1e4) + '만 원', hide: () => hideSeconds(st).toFixed(2) + '초', cue: () => handleSec(st).toFixed(2) + '초',
    cool: () => hideCooldown(st) + '초', cctv: () => Math.round(CFG.MON.GLITCH_P * PERKS.cctv.mul ** (perks.cctv || 0) * 100) + '%', safe: () => (stealRate(st) * 100).toFixed(2).replace(/0$/, '') + '%' }[k]();
}
function perkChange(k) { const a = perkVal(k, nextPerks); return canPick(nextPerks, k) ? `${a} → ${perkVal(k, { ...nextPerks, [k]: (nextPerks[k] || 0) + 1 })}` : `${a} (최대)`; }
function renderReward() {
  const box = $('end-reward'), clear = S.ending === 'CLEAR';
  box.classList.toggle('hidden', !clear);
  if (picksLeft > 0 && !Object.keys(PERKS).some((k) => canPick(nextPerks, k))) picksLeft = 0; // 모든 보상이 최대치
  $('btn-restart').disabled = clear && picksLeft > 0;
  if (!clear) return;
  const over = Math.max(0, S.market.cash - CFG.GOAL_CASH), U = CFG.REWARD.UNIT;
  const head = picksLeft > 0 ? `초과 수익 ${fe(over)}원 — 보상을 ${picksLeft}개 더 고르세요`
    : rewardPicks(S.market.cash) > 0 ? '보상 선택 완료' : `초과 수익 ${fe(over)}원 — ${fe(U)}원을 넘길 때마다 보상 1개 (최대 ${CFG.REWARD.MAX}개)`;
  box.innerHTML = `<div class="rw-h">${head}</div><div class="rw-g">` +
    Object.entries(PERKS).map(([k, p]) => `<button data-perk="${k}" ${picksLeft > 0 && canPick(nextPerks, k) ? '' : 'disabled'}><b>${p.name} ${nextPerks[k] || 0}/${p.max}</b><span>${p.desc}</span><i>${perkChange(k)}</i></button>`).join('') +
    `</div><div class="rw-own">보유 보상: ${perkText(nextPerks) || '없음'}</div>` + (nextCarry.owe ? `<div class="rw-own owe">담보: 다음 밤은 ${fe(nextCarry.owe)}원 적게 시작한다</div>` : '');
}
$('end-reward').addEventListener('click', (e) => {
  const b = e.target.closest('[data-perk]'); if (!b || picksLeft <= 0) return;
  if (addPerk(nextPerks, b.dataset.perk)) { picksLeft--; sfx.blip('fill'); saveNextStage(); renderReward(); }
});
const BEST_KEY = 'blackmarket-v2-best';
function saveBest(k) {
  try {
    const b = JSON.parse(localStorage.getItem(BEST_KEY) || '{}');
    b.plays = (b.plays || 0) + 1; b[k] = (b[k] || 0) + 1;
    if (k === 'CLEAR' || k === 'GOOD') b.maxStage = Math.max(b.maxStage || 0, S.stage || 1);
    if (k !== 'BAD') b.maxAssets = Math.max(b.maxAssets || 0, Math.round(totalAssets(S.market)));
    if (k === 'CLEAR' || k === 'GOOD') { const sc = b.stageCash || (b.stageCash = {}), sg = S.stage || 1; sc[sg] = Math.max(sc[sg] || 0, Math.round(S.market.cash)); } // 단계별 최고 현금
    localStorage.setItem(BEST_KEY, JSON.stringify(b)); showBest();
  } catch { /* 저장 불가 환경 무시 */ }
}
const bestCashText = (b) => { const sc = b.stageCash || {}, ks = Object.keys(sc).sort(); return ks.length ? ' · 최고 현금 ' + ks.map((s) => `${s}단계 ${fe(Math.floor(sc[s] / 1e4))}만`).join(' / ') : ` · 최고 자산 ${fe(b.maxAssets || 0)}원`; };
function showBest() {
  try {
    const b = JSON.parse(localStorage.getItem(BEST_KEY) || '{}');
    $('best').textContent = b.plays ? `플레이 ${b.plays}회 · 최고 ${b.maxStage || 0}/${CFG.STAGE.COUNT}단계 클리어 · GOOD ${b.GOOD || 0} / NORMAL ${b.NORMAL || 0} / BAD ${b.BAD || 0} ${bestCashText(b)}` : '';
  } catch { /* 무시 */ }
}

// ── 이벤트 처리 · 공포 연출
// 그 밤의 기록 (엔딩 카드): 문 앞 방문, 숨어서 넘김, 잠가서 돌려보냄, 가짜 노크와 속은 횟수
const rec = () => S.rec || (S.rec = { door: 0, hid: 0, locks: 0, fakes: 0, fooled: 0 });
// 차트 표식: 제보·뉴스가 나온 캔들
function addMark(it) {
  const sym = it.tag === 'hint' ? it.sym : it.shock && it.shock[0]; if (!sym) return;
  const mk = S.marks || (S.marks = []);
  mk.push({ sym, seq: (S.market.seq && S.market.seq[sym]) || 0, k: it.tag === 'hint' ? 'hint' : 'news', up: it.tag === 'hint' ? it.dir > 0 : it.shock[1] > 0 });
  if (mk.length > 60) mk.shift();
}
// 처음 플레이: 첫 노크(진짜·가짜) 동안 한 번만 문구멍·CCTV 아이콘을 밝힌다(body.knock-tip). 문 앞이 비면 꺼지고 다시 켜지지 않는다.
// 양쪽 문을 똑같이 밝혀 방향·진짜 여부·숨을 순간은 알려 주지 않는다. 저장값 '2' = 아이콘까지 봤음('1'은 글 안내만 있던 때)
const TIP_KEY = 'blackmarket-v2-tips';
let knockTip = false;
function firstKnockTip() {
  try { if (localStorage.getItem(TIP_KEY) === '2') return; localStorage.setItem(TIP_KEY, '2'); } catch { return; }
  knockTip = true;
  log('info', '[처음 듣는 노크] 밝아진 아이콘을 봐라. 사무실 화면(SPACE)에서 문을 클릭하면 문구멍, C는 CCTV. 문고리 소리가 나면 두드리던 그 문이 살짝 벌어진다.');
  if (S.mode !== 'trade') toast('처음 듣는 노크: 밝아진 문을 클릭하면 문구멍, 작은 모니터는 CCTV');
}
// 사무실 화면: 밝힌 아이콘을 양쪽 문과 작은 TV 위에 맞춘다
function placeTips() {
  const on = knockTip && S.mode === 'office' && !peepSide;
  $('h-tips').classList.toggle('hidden', !on);
  if (on) for (const el of $('h-tips').children) { const [x, y] = office.spot(el.dataset.spot); el.style.left = x * 100 + '%'; el.style.top = y * 100 + '%'; }
}
const after = (sec, fn) => (timers.due ||= []).push([S.elapsedTime + sec, fn]);   // 소리의 한 지점에 맞춰 조금 뒤에 할 일. 게임 시간으로 세어 일시정지하면 소리와 함께 멈춘다
function handle(events) {
  const ln = (rec().line ||= []); while (S.elapsedTime >= ln.length * FX.LINE_SEC) ln.push(Math.round(totalAssets(S.market) / 1e4));   // 조간에 실을 밤사이 잔고(만 원)
  const quiet = hushed(S);   // 정적 중에는 뉴스 알림음도 내지 않는다(글은 그대로)
  const stole = events.some((e) => e.type === 'steal' || e.type === 'spared');   // 은신 성공 → 강탈 → 떠남은 한 줄로 합친다. 47번이 그냥 돌아간 것도 제 글이 있다
  for (const e of events) {
    if (e.type === 'news') { addMark(e.item); log(e.item.tag, e.item.text); if (quiet || e.item.list && timers.list) { /* 정적이거나, 상장 소리가 이미 울리고 있다(ambience) */ } else if (e.item.fx === 'drum') sfx.drum(1); else sfx.news(); if (e.item.list) { buildList(); crtShake(200); } }
    else if (e.type === 'hideEnd') { if (peekSeen) { peekSeen = false; try { localStorage.setItem(PEEK_KEY, '1'); } catch { /* 무시 */ } } if (isTouch()) setCrouch(false); if (e.early || !stole) sysLog(e.early ? '[경고] 너무 일찍 숨었다! 아직 문 앞에 있다…' : `은신 완료. (재사용 대기 ${e.cooldown}초)`, e.early ? 'horror' : 'sys'); sfx.lockerOut(); $('h-hide').textContent = ''; if (S.mode === 'hide') setMode('office'); }
    else if (e.type === 'monMove') {
      if (e.pos === 2) { if (S.mode !== 'cctv' && !peepSide || !watching(e.side)) sfx.step(0.3); }   // 보고 있으면 걸음마다 소리가 난다(ambience)
      else if (e.pos === 3) { rec().door++; if (watching(e.side)) doorWait = e.side; else { doorThreat(S.mon.side); firstKnockTip(); } }
    }
    else if (e.type === 'orderFill') {
      const o = e.order, r = e.r;
      if (r.ok) { toast(`[지정가 체결] ${LABEL[o.side]} ${o.sym} ${fe(r.qty)}주 @ ${fe(r.price)} · 수수료 ${fe(r.fee)}원${r.qty < o.qty ? ` (오른 값의 증거금에 맞춰 ${fe(o.qty - r.qty)}주 줄임)` : ''}`); sfx.blip('fill'); }
      else { sysLog(`[지정가 취소] ${LABEL[o.side]} ${o.sym} ${fe(o.qty)}주 @ ${fe(o.limit)} — ${r.msg}`, 'horror'); sfx.blip('err'); }
      if (S.mode === 'trade') renderTrade(true);
    }
    // doorRattle(숨을 순간)은 글·경고음·화면 흔들림으로 알리지 않는다: 문고리 덜컥 소리(모든 화면), 사무실 화면(문이 살짝 열림), 문구멍(괴물이 숙여 손잡이를 잡음)
    else if (e.type === 'monEnter') { timers.peek = 0; if (e.hunting) sysLog('문이 열렸다… 발소리가 곧장 이쪽으로 온다.', 'horror'); sfx.doorEnter(e.side); if (e.hunting) sfx.growl(); }
    else if (e.type === 'lockerBurst') { // 너무 일찍 숨었거나(소리) 틈으로 눈이 마주쳤다: 사물함 철문이 벌컥
      if (e.spotted) sfx.growl(); sfx.lockerBurst(); crtShake(600); document.body.classList.add('shaking');
      const f = $('flash'); f.style.transition = 'none'; f.style.opacity = 0.75; requestAnimationFrame(() => { f.style.transition = 'opacity .4s'; f.style.opacity = 0; });
      sysLog('쾅! 사물함 철문이 벌컥 열렸다. …찾았다.', 'horror'); $('h-hide').textContent = '';
    }
    else if (e.type === 'doorBurst') {
      if (S.mode !== 'office' || peepSide) setMode('office');   // 반대쪽 문구멍을 보고 있었어도 사무실로: 소리만 나고 빈 복도가 보이지 않게
      office.look(e.side === 'L' ? -1 : 1, -0.1); sfx.doorBurst(); const f = $('flash'); f.style.transition = 'none'; f.style.opacity = 0.7; requestAnimationFrame(() => { f.style.transition = 'opacity .45s'; f.style.opacity = 0; }); crtShake(600); document.body.classList.add('shaking');
      sysLog('쾅! 철문이 벌컥 열렸다!', 'horror');
    }
    else if (e.type === 'liquidate') { sysLog(`[강제청산] ${e.sym} 포지션이 전액 청산되었습니다.`, 'horror'); sfx.liquidated(); after(sfx.LIQ_BOOM, () => crtShake(300)); renderTrade(true); }
    else if (e.type === 'doom') { sysLog('[파산] 전 재산을 잃었다. 문 밖에서 북소리가 멈췄다… 퉁퉁퉁사후르가 온다!', 'horror'); sfx.laugh(); knock(S.mon.side); crtShake(400); timers.knock = 1.2; }
    else if (e.type === 'steal' && e.kept) { rec().hid++; sysLog(`[약속] 숨어서 넘겼다. 사무실을 뒤졌지만 돈에는 손대지 않았다. (은신 재사용 대기 ${hideCooldown(S)}초)`); }
    else if (e.type === 'steal') { rec().hid++; sysLog(`[습격] 숨어서 넘겼다. 사무실을 뒤지고 현금 ${fe(e.amount)}원(${(stealRate(S) * 100).toFixed(1)}%)을 가져갔다. 보유 주식은 무사. (은신 재사용 대기 ${hideCooldown(S)}초)`, 'horror'); toast(`…현금 ${fe(e.amount)}원이 사라졌다`); sfx.laugh(); crtShake(250); if (S.mode === 'trade') renderTrade(true); }
    else if (e.type === 'hunt') { sysLog('[!!] 현금 2,000만 원 달성. …복도 끝에서 북소리가 빨라진다. 06:00까지 살아남아라. (사냥 모드: 퉁퉁퉁사후르가 더 자주, 더 빨리 온다)', 'horror'); toast('목표 달성! 이제 06:00까지 버텨라 — 퉁퉁퉁사후르가 사냥을 시작했다'); sfx.laugh(); crtShake(300); }
    else if (e.type === 'fakeKnock') { doorThreat(e.side); rec().fakes++; firstKnockTip(); }   // 가짜 노크: 거래 화면에서는 진짜 도착과 똑같다
    else if (e.type === 'lockRepel') { rec().locks++; const w = watching(e.side) ? office.repel(e.side, S.elapsedTime) : 0; if (w > 0) lockWait = { side: e.side, at: S.elapsedTime + w }; else lockRattle(e.side); }
    else if (e.type === 'fakeEnd') sysLog('문 앞의 기척이 사라졌다.');
    else if (e.type === 'monLeave') { if (e.from >= 3 && !stole) sysLog('문 앞의 기척이 물러갔다.'); if (e.inside) { sfx.doorLeave(e.side); const r = rec(); r.mess = ((r.mess || '') + e.side).slice(0, 6); office.setMess(r.mess); } } // 뒤지고 나간 사무실은 어질러져 있다
    else if (e.type === 'phoneRing') {
      sysLog(S.phone.n === 1 ? '[전화] 책상 위 전화가 울린다. 사무실 화면(SPACE)에서 전화기를 클릭하면 받는다. 끝까지 안 받으면 그것이 벨소리를 듣고 온다.' : '[전화] 전화가 또 울린다.');
      toast(isTouch() ? '전화가 울린다. 사무실 화면에서 전화 받기' : '전화가 울린다 · T: 전화 받기'); timers.ring = 0; touchBar();
    }
    else if (e.type === 'phoneEnd') {
      sfx.phoneStop(); touchBar(); hoverTip(lastHover); if (e.was === 'call' && e.why !== 'cut') sfx.handset(false);
      if (e.why === 'missed') sysLog('[전화] 벨이 멎었다. …복도 끝에서 무언가 이쪽을 돌아본다.', 'horror');
      else sysLog(e.why === 'cut' ? '[전화] 전화가 뚝 끊겼다.' : { breath: '[전화] 숨소리만 들리다 끊겼다.', gone: '[전화] 저쪽에서 먼저 끊었다.', kind: `[전화] ${SORRY} 전화가 끊겼다.` }[S.phone.offer] || '[전화] 대답하지 않자 저쪽에서 끊었다.');
    }
    else if (e.type === 'debt') { sysLog(`[전화] 약속한 시간이다. 현금 ${fe(e.amount)}원을 가져갔다.${e.left ? ` 남은 빚 ${fe(e.left)}원.` : ' 빚을 모두 갚았다.'}`, 'horror'); toast(`…현금 ${fe(e.amount)}원이 빠져나갔다`); sfx.whisper(0.6); if (S.mode === 'trade') renderTrade(true); }
    else if (e.type === 'phonePay' && e.offer !== 'kind') { sysLog(`[전화] ${e.offer === 'bet' ? '살아남았다' : '침묵을 지켰다'}. 약속한 현금 ${fe(e.amount)}원이 들어왔다.`); toast(`현금 +${fe(e.amount)}원`); sfx.blip('fill'); if (S.mode === 'trade') renderTrade(true); }
    else if (e.type === 'neighbor') after(2.4, () => { sfx.nextDoor(); crtShake(200); sysLog('[옆 사무실] 벽 너머에서 비명이 들렸다. …벽에 그은 금이 하나 늘었다.', 'horror'); office.addTally(); });   // 옆 철문으로 들어갈 만큼 기다린다(보고 있으면 정말 그 문으로 들어간다)
    else if (e.type === 'spared') { sfx.spared(e.side); sysLog(`문고리가 멈췄다. …문 밑으로 ${fe(CFG.PHONE.KIND)}원이 들어와 있다.`, 'horror'); toast('그것이 그냥 돌아간다'); [1.5, 2.4, 3.3].forEach((t, i) => after(t, () => sfx.step(0.5 - i * 0.15))); }   // 47번에게 돈을 빌려줬었다
    else if (e.type === 'repaid') sysLog(`[전화] 47번이 빌려 간 ${fe(e.amount)}원을 갚고 갔다.`, 'horror');
    else if (e.type === 'ending') onEnding(e.ending);
  }
}
function ambience(dt) {
  if (timers.due) timers.due = timers.due.filter(([at, fn]) => S.elapsedTime < at || void fn());
  const ph = S.phone, dk = isDark(S);
  if (ph.phase === 'ring' && (timers.ring = (timers.ring ?? 0) - dt) <= 0) { sfx.ring(); office.ringPhone(sfx.RING_SEC); timers.ring = 2.7; }
  if (ph.phase === 'call' && (timers.voice = (timers.voice ?? 0) - dt) <= 0) {   // 말한 뒤에는 대답을 기다리며 숨을 쉰다
    if (ph.offer === 'breath' || timers.said) { sfx.phoneBreath(ph.offer === 'breath' ? 1 : 0.4); timers.voice = 2.4; } else { const sec = CALLS[ph.offer][0].length / SAY_CPS - 0.6; sfx.phoneVoice(sec, ph.offer === 'kind'); timers.said = true; timers.voice = sec + 0.8; }
  }
  if (timers.dark && !dk && !hushed(S)) sfx.lightsOn(); timers.dark = dk;
  if (ph.debt && !timers.owe && S.elapsedTime >= CFG.PHONE.DUE - 20 && S.elapsedTime < CFG.PHONE.DUE) { timers.owe = true; sysLog(`[전화] 곧 ${clockText(CFG.PHONE.DUE)}. 빌린 돈 ${fe(ph.debt)}원을 가져간다.`, 'horror'); }
  const pos = monNear(), steps = office.takeSteps();   // steps: 보이는 괴물이 바닥을 디딘 횟수. 보고 있을 때는 발이 닿는 순간 소리가 난다
  if (lockWait && (S.elapsedTime >= lockWait.at || !watching(lockWait.side))) lockRattle(lockWait.side);
  if (S.hiding && S.mon.peekAt) { // 들여다보기: 발소리가 사물함 앞에서 멎고 → 나무가 삐걱이며 허리를 숙인다 → (오래 볼 때) 반 걸음 물러나는 척
    const k = S.elapsedTime - S.mon.peekAt, len = S.mon.peekEnd - S.mon.peekAt;
    if (timers.peek === 0 && k > -0.75) { timers.peek = 1; sfx.lean(); }
    if (timers.peek === 1 && len > 2.8 && k > len * 0.42) { timers.peek = 2; sfx.stepInside(0.8); }
  }
  const up = S.news.find((n) => n.list && n.t > S.elapsedTime), wait = up ? up.t - S.elapsedTime : 9;   // 03:00 상장: 부푸는 소리를 먼저 틀어, 종이 울리는 순간에 종목이 뜨고 화면이 흔들린다
  if (!timers.list && wait <= sfx.LISTING_LEAD && wait > sfx.LISTING_LEAD - 0.2 && !doorNear()) { timers.list = true; sfx.listing(); }   // 문 앞에 누가 있으면(진짜·가짜 똑같이) 틀지 않는다: 노크와 문고리 소리를 덮지 않게. 그때는 뉴스와 함께 북소리만 난다
  const hour = Math.floor(S.elapsedTime / (CFG.GAME_SECONDS / 6));                          // 정각(01:00~05:00)마다 벽시계 종
  if (timers.hour === undefined) timers.hour = hour; else if (hour > timers.hour) { timers.hour = hour; if (hour < 6 && !hushed(S)) sfx.chime(); }
  const blind = S.mode === 'cctv' && !camDead() && pos < 3 && S.elapsedTime < S.mon.glitchUntil;            // CCTV 신호 끊김
  if (blind && !timers.blind) sfx.signalLost(); timers.blind = blind;
  const fk = fakeActive(S) && pos === 0, fkKnock = fk && S.elapsedTime < S.mon.fakeKnockEnd; // 가짜 노크 중(노크 → 조용)
  if (pos === 0 && !fk && S.elapsedTime > 20 && (timers.decoy = (timers.decoy ?? 12) - dt) <= 0) { [() => sfx.drum(0.3), () => sfx.step(0.3), () => sfx.whisper(0.5), () => sfx.drag()][Math.floor(Math.random() * 4)](); timers.decoy = 10 + Math.random() * 14; } // 가짜 기척
  if ((pos >= 2 || fk) && !hushed(S) && !beforeHush(S, 1.3) && (timers.drum -= dt) <= 0) { pos === 2 ? sfx.tungChant(0.5) : sfx.drum(0.7); timers.drum = (pos === 2 ? 4.5 : 2.5) + Math.random(); } // 북소리
  if (S.mode === 'cctv' || peepSide) { if (steps) { sfx.step(0.3); timers.step = 1.8; } }            // 보고 있다: 걸음마다
  else if (pos === 2 && (timers.step -= dt) <= 0) { sfx.step(0.3); timers.step = 1.8; }            // 문 근처: 희미한 발소리
  const mn = S.mon;
  if (beforeHush(S, 1.3)) { if (!timers.last && !S.hiding && !doorWait) { timers.last = true; knock(mn.side || mn.fakeSide); } } else if (!beforeHush(S, 2.2)) timers.last = false; // 마지막 노크는 늘 정적 바로 앞에: 똑똑똑, 그리고 뚝
  if ((pos >= 3 && !mn.rattled && !mn.burstAt || fkKnock) && !beforeHush(S, 2.2) && !S.hiding && (timers.knock -= dt) <= 0) { knock(mn.side || mn.fakeSide); timers.knock = knockGap(); } // 문 앞: 노크(간격이 들쭉날쭉해 멈춘 건지 쉬는 건지 소리로는 알기 어렵다)
  if (pos >= 3 && mn.rattled && !mn.inside && !mn.burstAt && S.elapsedTime >= handleAt(S) && S.mode !== 'jumpscare') { if (sfx.hasSample('handle')) { if (!timers.handle) { sfx.handleOpen(S.mon.side); timers.handle = true; } } else if ((timers.rattle = (timers.rattle ?? 0) - dt) <= 0) { sfx.rattle(S.mon.side); timers.rattle = 0.55; } } if (!mn.rattled) timers.handle = false; // 문고리 덜컥 소리: 숨을 신호. 어느 화면에서든 들린다(2026-12-18 사용자 요청)
  if (pos >= 3 && steps && (S.hiding ? (mn.inside || mn.hunting) && !office.gazing : mn.burstAt)) sfx.stepInside(1, mn.hunting || !S.hiding);   // 사무실 안 발소리(발톱이 바닥을 긁는다): 은신 중에는 아래 틈으로 보이는 발과, 문을 박차고 달려들 때는 뛰는 발과 맞는다
  if (S.hiding && (mn.inside || mn.hunting) && (timers.heart = (timers.heart ?? 0) - dt) <= 0) { sfx.heart(); timers.heart = 0.55; }   // 심장 박동
  if (!S.hiding) timers.breath = 4.7; else if (!mn.inside && !mn.hunting && (timers.breath = (timers.breath ?? 4.7) - dt) <= 0) { sfx.breath(); timers.breath = 2.1; }   // 떨리는 숨: hideSound(4.6초)에 이어서. 그것이 들어오면 숨을 참고 심장 소리만 남는다
  if (S.hiding && mn.inside && (timers.sniff = (timers.sniff ?? 1) - dt) <= 0) { sfx.sniff(); timers.sniff = 2.2; }   // 사물함 앞에서 킁킁
}

// ── 거래 화면 이상 현상: 잠깐 나타났다 저절로 되돌아온다. 숫자·버튼·가격은 절대 건드리지 않고 클릭도 막지 않는다.
// 문 앞에 누군가 있으면(진짜·가짜 노크 공통) 나오지 않고, 나와 있던 것도 바로 지운다: 노크를 가려낼 단서가 되지 않게.
let oddUndo = null, oddT = 0, oddTick = null, oddLast = '';
const oddClear = () => { if (oddUndo) oddUndo(); oddUndo = oddTick = null; };
const pick = (a) => a[Math.floor(Math.random() * a.length)], span = ([a, b]) => a + Math.random() * (b - a);
const ODD = {
  eyes() { $('odd-eyes').classList.add('on'); sfx.whisper(0.3); oddT = 3.2; oddUndo = () => $('odd-eyes').classList.remove('on'); },   // 어두운 화면에 비친 눈
  type(s = pick(TRACES.type)) { // 차트 아래 안내 글(휴대폰은 소식 한 줄)이 저절로 지워지고 다른 글이 쳐진다
    const el = isPhone() ? $('mticker') : $('chint'), was = el.textContent; let n = 0, w = 0.4;
    el.textContent = ''; el.classList.add('odd'); oddT = 0.4 + s.length * 0.13 + 1.8;
    oddTick = (dt) => { if (el.classList.contains('odd') && n < s.length && (w -= dt) <= 0) { el.textContent = s.slice(0, ++n); w = 0.13; sfx.typeKey(); } };
    oddUndo = () => { el.classList.remove('odd'); if (isPhone()) tick(); else el.textContent = was; };
  },
  chat() { // 47번 단말기가 소식 칸에 말을 걸었다가 지운다
    let s; if (realDawn()) { const d = new Date(), m = d.getMinutes(); s = fill(TRACES.dawn[dawnSaid++], { now: `${d.getHours() || 12}시 ${m ? m + '분' : '정각'}` }); }
    else { S.oddChat = ((S.oddChat ?? Math.floor(Math.random() * TRACES.chat.length) - 1) + 1) % TRACES.chat.length; s = TRACES.chat[S.oddChat]; }
    const li = document.createElement('li'); li.className = 'k-info odd'; li.innerHTML = '<small>--:--</small><b class="tg">47번</b>'; li.append(s); $('log').prepend(li); sfx.typeKey();
    const el = $('mticker'); if (isPhone() && !tickToast) { el.classList.add('odd'); el.textContent = '[47번] ' + s; }
    oddT = 4.2; oddUndo = () => { li.remove(); el.classList.remove('odd'); tick(); };
  },
  kind() { // 종목 설명 한 줄이 잠깐 바뀐다
    const els = document.querySelectorAll('#stocks .kd'), el = els[Math.floor(Math.random() * els.length)], was = el.textContent;
    el.textContent = pick(TRACES.kind); el.classList.add('odd'); oddT = 2.2; oddUndo = () => { el.textContent = was; el.classList.remove('odd'); };
  },
};
// 실제로도 새벽에 하고 있으면 47번이 먼저 알은체한다: 켜 둔 동안 두 마디뿐이다
let dawnSaid = 0; const realDawn = () => dawnSaid < TRACES.dawn.length && new Date().getHours() < FX.DAWN;
function odd(dt) {
  if (doorNear() || S.mon.doomed) { oddClear(); return; }
  if (oddUndo) { if (oddTick) oddTick(dt); if ((oddT -= dt) <= 0) oddClear(); return; }
  if (S.last && !S.last.told) { S.last.told = true; feedAdd('info', 'horror', S.elapsedTime, lastText(TRACES.mine, S.last)); ODD.type(lastText(TRACES.again, S.last)); return; }   // 실패한 다음 밤: 거래 화면을 처음 여는 순간 소식 맨 위에 내 마지막 접속이 남아 있고, 차트 아래에 어젯밤 이야기가 쳐진다
  if ((timers.odd = (timers.odd ?? span(FX.ODD_FIRST)) - dt) > 0) return;
  timers.odd = span(FX.ODD_GAP) * FX.ODD_STAGE[(S.stage || 1) - 1];
  const ks = Object.keys(ODD).filter((k) => k !== oddLast && !(k === 'eyes' && sel === 'TUNG'));   // TUNG 제보에 '차트가 얼굴 모양'이 있어 헷갈리지 않게
  oddLast = realDawn() ? 'chat' : pick(ks); ODD[oddLast]();
}

// ── 타이틀의 방문(motion.js VISIT): 시작 화면을 보고 있으면 오른쪽 문이 열리고, 괴물이 고개만 내밀어 쳐다보다가 간다. 그림과 소리뿐이고 게임에는 영향이 없다
let visitT = null, visitIn = FX.VISIT_FIRST;   // visitT: 지금 몇 초째인지(방문 중이 아니면 null) · visitIn: 다음 방문까지 남은 초
const VISIT_CUES = [[0, () => sfx.handleOpen('R')], [4.4, () => sfx.lean('R')], [VISIT.CLOSE, () => sfx.hasSample('handle') && sfx.handleOpen('R', 2)], [VISIT.SHUT, () => sfx.doorLeave('R', FX.VISIT_THUD)]];   // 문고리와 삐걱임 → 나무 몸이 우두둑 기운다 → 같은 녹음의 긴 삐걱임(2초부터)으로 닫힌다 → 쿵
// 문이 놓일 자리. 가운데에 뜬 창(계약서, 단계 선택)이 있으면 그 오른쪽 빈 곳으로 비키고, 문이 들어갈 만큼 비어 있지 않으면 null
function visitSpot() {
  const box = storyOpen() ? $('t-story') : stageOpen() ? $('t-stage') : null, r = box ? box.getBoundingClientRect().right : 0;
  return innerWidth - r < innerHeight * 0.3 ? null : Math.max(VISIT.AT, r / innerWidth);
}
const visitHush = () => visitT !== null && visitT < VISIT.SHUT + 1;   // 문이 열리기 전부터 닫힐 때까지: 음악이 멎고 문 위에 겹치는 공지가 흐려진다
function titleVisit(dt) {
  $('title').classList.toggle('visit', visitHush());
  if (visitT === null) {
    if (document.body.classList.contains('off') || (visitIn -= dt) > 0) return;
    if (visitSpot() === null) { visitIn = 1; return; }   // 가려서 안 보인다: 창이 닫히면 온다
    visitT = -VISIT.LEAD; office.setFpsCap(quality.fps);
  }
  const was = visitT; visitT += dt;
  for (const [at, cue] of VISIT_CUES) if (was < at && visitT >= at) cue();
  if (visitT < VISIT.END) office.setVisit(visitT, visitSpot() ?? VISIT.AT);
  else { visitT = null; visitIn = span(FX.VISIT_GAP); office.setVisit(null); office.setFpsCap(30); }
}
// 방문 중에 게임을 시작하거나 전원을 끈다: 삐걱임이 게임까지 따라오면 숨을 신호로 들린다
function stopVisit() { if (visitT !== null) { visitT = null; sfx.cutFx(); office.setVisit(null); office.setFpsCap(30); } visitIn = FX.VISIT_FIRST; }

// 배경음악: 상황에 맞는 곡 하나만 (교차 페이드는 audio.js)
function music() {
  let n = null;
  if (S.mode === 'title') n = 'title';
  else if (playing()) n = doorNear() ? 'door' : S.elapsedTime >= CFG.GAME_SECONDS / 2 ? 'dawn' : S.mode === 'trade' ? 'trade' : 'office';
  sfx.setHush(playing() ? hushed(S) : visitHush());   // 노크가 멈추면 뚝: 진짜·가짜 똑같이
  sfx.setBgm(n); sfx.audioTick();
}
// ── 메인 루프: 시장·시간·괴물은 항상 갱신, 렌더는 현재 모드만
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - lastFrame) / 1000); lastFrame = now;
  music(); tapeTick(dt, now, S.mode !== 'title' || (!document.body.classList.contains('off') && $('t-story').classList.contains('hidden')) ? S.mode : '');   // 꺼진 화면과 계약서 위로는 띠가 지나가지 않는다
  if (playing() && !S.paused) {
    const d = dt * CFG.TIME_SCALE;
    S.crouch = S.hiding && crouchHeld;
    handle(advance(S, d)); if (!S.ending) { ambience(d); checkLiq(); }
    if (now - lastSave > 5000) { lastSave = now; saveGame(); }
  }
  const near = playing() && doorNear(); if (!near) knockTip = false;
  document.body.classList.toggle('door-near', near); document.body.classList.toggle('knock-tip', knockTip); placeTips(); placeCall();
  crtRisk(playing() && camDead() ? 40 : playing() && S.mode !== 'trade' ? (S.mon.pos < 3 && S.elapsedTime < S.mon.glitchUntil && S.mode === 'cctv' ? 70 : (S.hiding && (S.mon.inside || S.mon.hunting || S.mon.lockerBurst) ? 22 : peepSide ? [0, 0, 8, 28][monNear()] : S.mode === 'cctv' ? [0, 0, 15, 30][fakeActive(S) ? 3 : monNear()] : [0, 0, 15, 90][fakeActive(S) ? 3 : monNear()])) : 0); // 은신 중 뒤지는 장면은 노이즈를 줄여 틈으로 보이게. CCTV는 문 앞(가짜 노크 포함)에서도 노이즈를 덜 얹어 실루엣이 보이게 한다 // 퉁퉁퉁사후르가 가까울수록 화면 노이즈 증가. 거래 화면은 노이즈·떨림 없이 차트 테두리만
  const m = S.mode, ni = (m === 'title' ? 1 : S.stage || 1) - 1;
  office.setNight(CFG.STAGE.FLICKER[ni], CFG.STAGE.DIM[ni], ni);   // 단계가 오를수록 형광등이 잦게 꺼지고 조금 어둡다. 빛의 색과 테이프가 낡은 정도도 밤마다 다르다
  if (m === 'title') {
    const d = new Date(); office.setClock(d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60); // 타이틀: 실제 현재 시각
    titleVisit(dt); office.setStage(1, 12); office.setMonster(null); office.update(dt, now / 1000); office.render(now);
  } else if (m === 'trade') { if (doorWait) doorArrive(); if (!S.paused) odd(dt); if (now - lastUi > 250 || forceChart || S.market.tickN !== lastTick) { lastUi = now; renderTrade(false); } }
  else if (m === 'office' || m === 'hide' || m === 'cctv') {
    if (S.paused) { if (now < redrawTill) office.render(now); return; }
    office.setPhone(S.phone.phase); office.setDark(isDark(S));
    office.setClock(S.elapsedTime); // 게임 시각 (실제 1초 = 게임 1분): 00:00에 12시, 06:00에 6시
    const dpos = fakeActive(S) && !S.mon.pos ? 3 : monNear(); // 가짜 노크도 형광등 깜빡임은 진짜 문 앞과 같다
    office.setStage(dpos, dpos * 30); const blind = S.mon.pos < 3 && S.elapsedTime < S.mon.glitchUntil; // CCTV 신호 끊김: 괴물이 화면에 안 잡힌다
    if (peepSide) { office.setPeep(peepSide, blind); if (office.doorAngle(peepSide) > 0.3) setPeep(null); } // 문구멍도 복도 불이 꺼지면(신호 끊김) 괴물이 안 보인다. 문이 열리면 빠진다
    office.setFake(fakeActive(S) && !S.mon.pos ? S.mon.fakeSide : null); // 가짜 노크: 사무실 화면도 붉은 빛·노크는 같고, 문이 열리지 않는다. 문구멍·CCTV로는 빈 복도
    const mn = S.mon, B = CFG.MON, T = S.elapsedTime, phase = mn.lockerBurst ? 'locker' : mn.burstAt ? 'burst' : mn.hunting ? 'hunt' : mn.inside ? 'inside' : mn.rattled && T >= handleAt(S) ? 'rattle' : 'wait';
    office.setMonster({ side: mn.side, pos: mn.pos, near: blind ? 0 : monNear(), phase, T, blind, by: mn.pos === 3 && !mn.doomed ? mn.attackAt - doorCue(S) - 1.4 - T : 9, gaze: mn.peekAt ? { at: mn.peekAt - mn.insideAt, end: mn.peekEnd - mn.insideAt } : null,
      at: { locker: mn.burstAt - B.LOCKER_BURST, burst: mn.burstAt - B.BURST, hunt: mn.lockerAt - B.HUNT, inside: mn.insideAt, rattle: handleAt(S), wait: 0 }[phase] });
    if (doorWait && (!office.arriving || beforeHush(S, 1.3))) doorArrive();
    office.setCrouch(!!S.crouch); /* 문틈·숙인 자세는 문고리 소리와 함께: 정적 중에는 화면으로도 진짜인지 알 수 없다 */ office.update(dt, now / 1000); office.render(now);
    if (now - lastUi > 250) { lastUi = now; renderHud(); }
  } else if (m === 'jumpscare') {
    const hits = office.jumpHits, last = hits[hits.length - 1];   // 방망이가 내려치는 순간들 (motion.js HITS)
    const hitNow = hits.findIndex((h) => jumpT <= h && jumpT + dt > h);
    jumpT += dt; office.update(dt, now / 1000); office.render(now);
    if (hitNow >= 0) { tapeHit(hitNow === hits.length - 1 ? 1 : 0.7); sfx.batHit(hitNow === hits.length - 1); crtShake(hitNow === hits.length - 1 ? 900 : 500); }
    const f = $('flash'); f.style.transition = 'none';
    const lastHit = hits.filter((h) => jumpT > h).pop();
    if (jumpT > last) { f.style.background = '#000'; f.style.opacity = Math.min(1, 0.55 + (jumpT - last) * 0.5); } // 세 번째에 쓰러지며 서서히 암전
    else if (lastHit !== undefined) { f.style.background = '#000'; f.style.opacity = Math.max(0, 0.6 - (jumpT - lastHit) * 2); } // 맞을 때마다 눈앞이 번쩍 꺼졌다 돌아온다
    else f.style.opacity = Math.max(0, 1 - jumpT * 5);
    if (jumpT > last + 1.25) { f.style.background = ''; f.style.opacity = 0; showEnding(); }
  } else if (m === 'end' && press && press.next().done) press = null;
}

// ── 입력
// 종목을 바꾸면 차트에 띄운 주문 메뉴를 닫고 지정가 칸도 그 종목의 가격으로: 앞 종목의 가격으로 주문이 나가지 않게
function selectStock(sym) {
  if (sym !== sel) { sel = sym; closeMenu(); if (otype === 'limit') $('lprice').value = S.market.prices[sel]; }
  buildList(); forceChart = true; renderTrade(true);
}
$('trade').addEventListener('pointerdown', (e) => { if (!e.target.closest('#cmenu')) closeMenu(); });   // 메뉴에 적힌 수량·배율이 지금 값과 달라지지 않게
$('stocks').addEventListener('click', (e) => { const el = e.target.closest('.stock'); if (el) selectStock(el.dataset.sym); });
// % 버튼: 진입이면 살 수 있는 최대 수량(지정가 주문이면 그 지정가로), 청산이면 보유 수량 기준
document.querySelectorAll('.pct').forEach((b) => b.addEventListener('click', () => {
  const p = Number(b.dataset.p), hh = S.market.holdings[sel], a = action();
  const base = a === 'buy' ? maxBuy(S.market, sel, lev(), orderPrice()) : a === 'short' ? maxShort(S.market, sel, lev(), Math.max(orderPrice(), S.market.prices[sel])) : a === 'cover' ? hh.sq : hh.qty;   // 공매도는 지정가가 현재가보다 낮으면 바로 현재가에 체결된다
  $('qty').value = Math.max(base > 0 ? 1 : 0, p === 1 ? base : Math.floor(base * p)); renderTicket();
}));
$('levs').onclick = (e) => { const b = e.target.closest('[data-lev]'); if (!b) return; $('lev').value = b.dataset.lev; markLev(); explain(lev() > 1 ? 'lev' : null); };
$('tab-long').onclick = () => setSide('long', side === 'long' ? act : 'open');
$('tab-short').onclick = () => setSide('short', side === 'short' ? act : 'open');
$('act-open').onclick = () => setSide(side, 'open');
$('act-close').onclick = () => setSide(side, 'close');
$('btn-submit').onclick = submit;
$('lp-now').onclick = () => { $('lprice').value = S.market.prices[sel]; renderTicket(); };
document.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
  const el = $(b.dataset.step), d = Number(b.dataset.d), v = Number(el.value) || 0;
  const stepv = b.dataset.step === 'lprice' ? Math.max(1, Math.round(S.market.prices[sel] * 0.002)) : 1;   // 가격은 0.2% 단위
  el.value = Math.max(1, v + d * stepv); renderTicket();
}));
for (const id of ['qty', 'lprice']) { $(id).addEventListener('input', renderTicket); $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (isTouch()) e.target.blur(); else submit(); } }); } // 휴대폰 자판의 '완료'가 주문을 넣지 않게
document.querySelectorAll('.ftabs button').forEach((b) => { b.onclick = () => setFeed(b.dataset.f); });
$('positions').addEventListener('pointerdown', (e) => {   // 1초마다 다시 그려지므로 click 대신 누르는 순간 처리
  const c = e.target.closest('[data-close]'); if (c) { closePos(c.dataset.close); return; }
  const r = e.target.closest('[data-pos]'); if (r) selectStock(r.dataset.pos);
});
$('ot-mkt').onclick = () => { setOtype('market'); explain('market'); };
$('ot-lmt').onclick = () => { setOtype('limit'); explain('limit'); };
document.querySelectorAll('.q-btn').forEach((b) => { b.onclick = () => openTerms(true); });
$('btn-tm-ok').onclick = () => openTerms(false);
$('log-pend').addEventListener('click', (e) => { const b = e.target.closest('[data-cancel]'); if (!b) return; if (cancelOrder(S.market, Number(b.dataset.cancel))) { toast('지정가 주문을 취소했습니다.'); renderTrade(true); } });
// 차트: 마우스 높이의 가격을 십자선으로 보여주고, 클릭하면 그 가격으로 지정가 주문 메뉴를 띄운다
const chartEl = $('chart');
const chartXY = (e) => { const q = chartEl.getBoundingClientRect(); return [(e.clientX - q.left) / uiZ, (e.clientY - q.top) / uiZ]; };   // offsetX·Y는 확대했을 때의 뜻이 브라우저마다 달라 쓰지 않는다
chartEl.addEventListener('mousemove', (e) => { hoverY = chartXY(e)[1]; if (S && S.mode === 'trade') redrawChart(); });
chartEl.addEventListener('mouseleave', () => { hoverY = null; if (S && S.mode === 'trade') redrawChart(); });
chartEl.addEventListener('click', (e) => {
  const mp = chartEl._map; if (!mp || !canTrade() || !S.market.listed[sel]) return;
  const [ox, oy] = chartXY(e);
  if (oy < mp.top || oy > mp.top + mp.plotH || ox > mp.plotW) { closeMenu(); return; }
  const price = mp.toPrice(oy), h = S.market.holdings[sel], q = $('qty').value, below = price < S.market.prices[sel];
  const btn = (side, label, ok) => `<button data-side="${side}" class="cm-${side}" ${ok ? '' : 'disabled'}>${label}</button>`;
  const menu = $('cmenu');
  menu.innerHTML = `<div class="cm-h">${sel} <b>${fe(price)}원</b> 지정가 · ${fe(q)}주${lev() > 1 ? ` · ${lev()}x` : ''}<span>${below ? '현재가보다 낮음' : '현재가보다 높음'}</span></div>` +
    btn('buy', '매수 (롱)', !h.sq) + btn('sell', '매도 (롱 청산)', h.qty > 0) + btn('short', '공매도 (숏)', !h.qty) + btn('cover', '환매 (숏 청산)', h.sq > 0) +
    '<button data-side="" class="cm-x">닫기</button>';
  menu.dataset.price = price; menu.classList.remove('hidden');
  const box = $('center').getBoundingClientRect(), cr = chartEl.getBoundingClientRect();
  if (isPhone()) { menu.style.left = Math.max(4, Math.min(ox, box.width - menu.offsetWidth - 6)) + 'px'; menu.style.top = Math.min(cr.top - box.top + oy + 8, box.height - menu.offsetHeight - 4) + 'px'; return; }
  menu.style.left = Math.min((cr.left - box.left) / uiZ + ox + 8, box.width / uiZ - 210) + 'px'; menu.style.top = Math.min((cr.top - box.top) / uiZ + oy + 8, box.height / uiZ - 230) + 'px';
});
$('cmenu').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const side = b.dataset.side, price = Number($('cmenu').dataset.price); closeMenu(); if (side) placeOrder(side, price); });
$('btn-panic').onclick = () => { if (!canTrade()) return; const any = Object.values(S.market.holdings).some((h) => h.qty || h.sq); sfx.blip(any ? 'sell' : 'err'); toast(any ? `비상 전량 청산(롱 매도·숏 환매): ${fe(sellAll(S.market))}원 회수` : '정리할 포지션이 없습니다.'); if (any) noise(); renderTrade(true); };
$('btn-look').onclick = toggleLook;
$('btn-cctv').onclick = toggleCctv; $('cc-close').onclick = toggleCctv; $('cc-lock').onclick = tryLock;
document.querySelectorAll('#cctv [data-cam]').forEach((b) => { b.onclick = () => setCam(b.dataset.cam); });
$('btn-hide').onclick = tryHide;
$('btn-pause').onclick = () => pause(true);
{ const b = TB('crouch'); // 누르고 있는 동안만 숙인다
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* 무시 */ } setCrouch(true); });
  b.addEventListener('pointerup', () => { if (!(S && S.paused)) setCrouch(false); });       // 일시정지(앱 전환) 중에 뗀 것은 무시(Ctrl과 같다)
  b.addEventListener('pointercancel', () => { if (!(S && S.hiding)) setCrouch(false); });   // 전화·알림이 터치를 끊은 것은 손을 뗀 것이 아니다. 은신이 끝나면 풀린다
  b.addEventListener('contextmenu', (e) => e.preventDefault()); }
$('touchbar').addEventListener('click', (e) => { const b = e.target.closest('[data-tb]'); if (b) ({ trade: toggleLook, back: () => setPeep(null), lock: tryLock, cctv: toggleCctv, hide: tryHide, crouch: () => {}, pause: () => pause(true) })[b.dataset.tb](); });
$('mtabs').addEventListener('click', (e) => { const b = e.target.closest('[data-mt]'); if (b) setMtab(b.dataset.mt); });
$('mticker').onclick = () => setMtab('feed');
$('look-l').onclick = () => office.look(-0.85, 0); $('look-r').onclick = () => office.look(0.85, 0); // 세로 화면은 좁아 양쪽 문이 화면 밖에 있다
$('btn-call').onclick = answer; $('ca-yes').onclick = accept; $('ca-no').onclick = () => { if (!S.paused) dropCall(); };
$('btn-restart').onclick = () => start(null, nextStage, nextPerks, nextCarry);
// 메인 메뉴로: 진행 중이면 저장해 두고(타이틀의 '이어하기'로 복귀) 타이틀 화면으로 돌아간다
function goTitle() {
  if (playing()) { S.paused = false; saveGame(); }
  sfx.cutFx(); sfx.suspendAudio(false);   // 문이 삐걱이는 중에 나와도 그 소리가 타이틀까지 따라오지 않게
  osdOff(); dropPaper(); for (const id of ['end', 'pause']) $(id).classList.add('hidden');
  $('flash').style.opacity = 0; document.body.classList.remove('shaking'); closeMenu();
  office.reset(); office.setTraces(1); office.updateScreen(drawMini); S.mode = 'end'; setMode('title');
  $('title').classList.remove('hidden'); $('t-set').classList.add('hidden'); $('t-stage').classList.add('hidden'); $('menu').classList.remove('hidden'); tmsg('');
  MENU[1].classList.toggle('dim', !hasSave()); menuSel(hasSave() ? 1 : 0); showBest();
}
$('btn-menu').onclick = goTitle;
$('btn-end-menu').onclick = goTitle;
$('btn-resume').onclick = () => pause(false);
$('btn-mute').onclick = () => toggleMute();
$('btn-music').onclick = () => toggleMusic();
$('quality').onchange = (e) => { const v = e.target.value; quality = { scale: Number(v), fps: v === '0.4' ? 30 : 60 }; document.body.classList.toggle('lowfx', v === '0.4'); office.setFpsCap(quality.fps); resize3d(); setBend(); };
// ── 타이틀 메뉴
const MENU = [...document.querySelectorAll('#menu .mi')];
let mi = 0;
const tmsg = (t) => { $('t-msg').textContent = t; };
function menuSel(i) { mi = (i + MENU.length) % MENU.length; MENU.forEach((b, k) => b.classList.toggle('sel', k === mi)); }
// 스테이지 선택: 최고 클리어 단계 + 1까지 열린다 (최고 기록의 maxStage 기준). 열린 단계는 언제든 다시 고를 수 있다.
const bestStage = () => { try { return JSON.parse(localStorage.getItem(BEST_KEY) || '{}').maxStage || 0; } catch { return 0; } };
const unlockedStage = () => Math.min(CFG.STAGE.COUNT, bestStage() + 1);
let si = 0;
const stageOpen = () => !$('t-stage').classList.contains('hidden');
// 스토리 안내(고용 계약서): 사이트에 들어올 때마다 타이틀 위에 먼저 뜨고, 메뉴의 '스토리'로 다시 본다. then = 확인 후 할 일
let storyThen = null;
const storyOpen = () => !$('t-story').classList.contains('hidden');
function openStory(open, then = null, forced = false) {   // forced: 첫 접속 계약서. 뒤로/ESC 없이 서명만 가능
  storyThen = then; $('t-story').classList.toggle('forced', open && forced);
  $('btn-sy-ok').textContent = tt(then ? '서명하고 출근하기 [ENTER]' : '서명하기 [ENTER]');
  $('t-story').classList.toggle('hidden', !open); $('title').classList.toggle('story', open); $('menu').classList.toggle('hidden', open); tmsg('');
  if (open) { $('t-story').scrollTop = 0; if (sfx.audioOn()) sfx.blip('order'); storyType(); } else storyFinish(false);
}
// 계약서 타자 효과: 조항을 한 글자씩 친다(굵게·색 강조 태그는 유지). 타이머는 이 체인 하나만, 닫거나 끝나면 지운다.
// 빠르기는 실제 시간에 맞춘다: 화면 그리기가 느린 기기는 타이머가 밀리므로 그사이 쳤어야 할 글자를 한꺼번에 친다(타이머마다 한 글자씩이면 13초가 1분으로 늘어난다)
const SY_LI = [...document.querySelectorAll('#t-story .sy-ty')], SY_HTML = SY_LI.map((li) => li.innerHTML), SY_SIGN = document.querySelector('#t-story .sy-sign');
const SY_CHAR = 0.015, SY_LINE = 0.2; // 글자당·줄 사이 초
const SY_HOLD = 0.4; // 다 보인 뒤 이만큼(초)은 서명을 받지 않는다: 넘기려고 두 번 누른 것이 서명이 되지 않게
let syTimer = 0, syQueue = [], syCur = null, syDue = 0, syOpenAt = 0;   // syDue: 다음 글자를 칠 시각 · syOpenAt: 서명을 받기 시작하는 시각
function storyType() {
  const el = $('t-story');
  clearTimeout(syTimer); el.classList.remove('done'); el.style.minHeight = '';
  SY_SIGN.classList.remove('signed');
  SY_LI.forEach((li, i) => { li.innerHTML = SY_HTML[i]; li.classList.add('sy-wait'); }); // 번호까지 그 줄을 칠 때 나타나게
  el.style.minHeight = el.offsetHeight + 'px';   // 다 친 크기로 상자를 고정해 치는 동안 흔들리지 않게
  syQueue = [];
  SY_LI.forEach((li, i) => {
    const w = document.createTreeWalker(li, NodeFilter.SHOW_TEXT), nodes = [];
    while (w.nextNode()) nodes.push(w.currentNode);
    nodes.forEach((n) => { syQueue.push({ n, full: n.textContent, at: 0, li: i }); n.textContent = ''; });
  });
  syCur = document.createElement('span'); syCur.className = 'sy-cur';
  syDue = performance.now(); syTick();
}
function syTick() {
  const now = performance.now(); let q = null, key = false, follow = false;
  while (syDue <= now) {
    while (syQueue.length && syQueue[0].at >= syQueue[0].full.length) { const was = syQueue.shift(); if (syQueue.length && syQueue[0].li !== was.li) syDue += SY_LINE * 1000; }
    if (!syQueue.length) { storyFinish(true); SY_SIGN.scrollIntoView({ block: 'nearest' }); return; }
    if (syDue > now) break;   // 줄 사이에서 쉰다
    q = syQueue[0]; SY_LI[q.li].classList.remove('sy-wait');
    const ch = q.full[q.at++]; q.n.textContent += ch; syDue += SY_CHAR * 1000 * (/[.,…]/.test(ch) ? 5 : 1);
    if (ch.trim()) key = true; if (q.at % 8 === 1) follow = true;
  }
  if (q) q.n.after(syCur);
  if (follow) syCur.scrollIntoView({ block: 'nearest' });   // 상자가 화면보다 길면 치는 곳을 따라 내려간다
  if (key && sfx.audioOn()) sfx.typeKey();   // 한꺼번에 친 글자도 소리는 한 번. 첫 클릭 전(오디오 잠김)에는 소리를 예약하지 않는다: 풀릴 때 한꺼번에 터지지 않게
  syTimer = setTimeout(syTick, syDue - now);
}
function storyFinish(show) {   // 남은 글자를 한 번에 채우고 서명란·버튼을 보인다(show=false면 정리만)
  clearTimeout(syTimer); syTimer = 0;
  syQueue.forEach((q) => { q.n.textContent = q.full; }); syQueue = [];
  SY_LI.forEach((li) => li.classList.remove('sy-wait'));
  if (syCur) syCur.remove();
  if (show) { $('t-story').classList.add('done'); syOpenAt = performance.now() + SY_HOLD * 1000; }
}
const storyTyping = () => !$('t-story').classList.contains('done');
$('t-story').addEventListener('click', (e) => { if (storyTyping() && !e.target.closest('#btn-sy-back')) storyFinish(true); });
// 서명하고 출근하기: 서명란에 펜으로 세 획(쓱쓱쓱)을 긋고 나서 넘어간다
const SIGN_SEC = 1.8;
let signing = false;
function storyOk() {
  if (signing || performance.now() < syOpenAt) return;
  signing = true; $('btn-sy-ok').disabled = true;
  SY_SIGN.scrollIntoView({ block: 'nearest' });   // 긴 계약서를 넘기고 바로 서명하면 서명란은 아직 화면 아래에 있다
  SY_SIGN.classList.add('signed'); sfx.penSign();
  setTimeout(() => { signing = false; $('btn-sy-ok').disabled = false; const then = storyThen; openStory(false); sfx.blip('fill'); if (then) then(); }, SIGN_SEC * 1000);
}
$('btn-sy-ok').onclick = () => { if (!storyTyping()) storyOk(); };
$('btn-sy-back').onclick = () => openStory(false);
function openStages(open) {
  if (feeding) return;
  $('t-stage').classList.toggle('hidden', !open); $('menu').classList.toggle('hidden', open); tmsg('');
  if (open) { si = unlockedStage() - 1; renderStages(); }
}
// 비디오테이프 꽂이: 밤마다 테이프 하나. 라벨은 손으로 쓴 글씨이고, 아직 못 여는 밤은 라벨이 뜯겨 있다
const TAPES = ['첫째 밤', '둘째 밤', '셋째 밤', '넷째 밤', '마지막 밤'];
const hand = (s, n) => [...s].map((ch, i) => { const a = Math.sin(n * 7.3 + i * 4.1), b = Math.sin(n * 3.7 + i * 9.2); return `<i style="transform:rotate(${(a * 5).toFixed(1)}deg) translateY(${(b * 1.3).toFixed(1)}px)">${ch === ' ' ? '&nbsp;' : ch}</i>`; }).join('');
function renderStages() {
  const u = unlockedStage(), done = bestStage();
  $('st-list').innerHTML = Array.from({ length: CFG.STAGE.COUNT }, (_, i) => {
    const n = i + 1, lock = n > u;
    const s = lock ? '<span class="st-s"><i class="lk"></i>잠김</span>' : n <= done ? '<span class="st-s ok">CLEAR</span>' : '<span class="st-s">도전 가능</span>';
    const G = CFG.STAGE, d = `출현 ×${G.P[i]} · 숨을 시간 ${(CFG.MON.DOOR_CUE * G.CUE[i] * (1 - CFG.MON.HUSH_K)).toFixed(1)}초 · 강탈 ${+(CFG.STEAL[i] * 100).toFixed(1)}%`; // 단계별 난이도 한 줄
    return `<button class="st n${n}${lock ? ' lock' : ''}${i === si ? ' sel' : ''}" data-st="${n}"${lock ? ' disabled' : ''}><span class="tp-no"><small>STAGE</small>${n}</span><span class="tp-l"><b>${hand(TAPES[i], n)}</b><small class="st-d">${lock ? '' : d.split(' · ').map((x) => x.replaceAll(' ', '&nbsp;')).join('&nbsp;· ')}</small></span>${s}</button>`;
  }).join('');
}
function stageSel(i) { if (feeding) return; const u = unlockedStage(); si = ((i % u) + u) % u; document.querySelectorAll('#st-list .st').forEach((b, k) => b.classList.toggle('sel', k === si)); }   // 다시 그리지 않아야 테이프가 미끄러져 나온다
// 고른 테이프를 뽑아 기기에 넣는다: 그림은 TAPE_IN 동안이고, 철컥 소리와 'PLAY ▶'는 밤이 시작될 때 난다
const TAPE_IN = 340; let feeding = 0;
function feedTape(n) {
  if (feeding) return; stageSel(n - 1); if (still.matches) return start(null, n);
  $('t-stage').classList.add('feed'); feeding = setTimeout(() => { feeding = 0; $('t-stage').classList.remove('feed'); start(null, n); }, TAPE_IN);
}
$('st-list').addEventListener('click', (e) => { const b = e.target.closest('.st'); if (!b || b.disabled) return; feedTape(Number(b.dataset.st)); });
$('st-list').addEventListener('mouseover', (e) => { const b = e.target.closest('.st'); if (b && !b.disabled && Number(b.dataset.st) - 1 !== si) stageSel(Number(b.dataset.st) - 1); });
$('btn-st-back').onclick = () => openStages(false);
function menuAct(act) {
  sfx.initAudio();
  if (act === 'start') openStages(true);
  else if (act === 'story') openStory(true);
  else if (act === 'continue') { const sv = hasSave() && loadSave(); if (sv && sv.market) start(sv); else { sfx.blip('err'); tmsg('저장된 기록이 없습니다.'); } }
  else if (act === 'settings') { $('t-set').classList.toggle('hidden'); $('menu').classList.toggle('hidden'); tmsg(''); }
  else if (act === 'quit') { tmsg(''); stopVisit(); document.body.classList.add('off'); sfx.powerOff(); setTimeout(() => { if (document.body.classList.contains('off')) { sfx.suspendAudio(true); quitApp(); } }, 1100); }
}
MENU.forEach((b, k) => { b.onmouseenter = () => menuSel(k); b.onclick = () => menuAct(b.dataset.act); });
// ── 첫 화면(꺼진 TV)의 설치: 게임을 켜기 전에 바로 앱으로 설치한다. 브라우저에서 볼 때만 있다
function installButton() { $('po-app').hidden = !canInstall(); }
const howOpen = () => !$('po-how').classList.contains('hidden');
function openHow(open) {
  $('po-how').classList.toggle('hidden', !open); $('po-main').classList.toggle('hidden', open);
  if (open) { const [steps, note] = howTo(); $('ap-how').innerHTML = steps.map((s) => `<li>${s}</li>`).join(''); $('ap-note').textContent = note; }
}
const PO_MSG = $('po-msg').textContent;
let asking = false;   // 설치 창을 기다리거나 띄워 둔 동안: 두 번 눌러도 한 번만 묻는다
$('btn-install').onclick = () => {
  $('btn-install').blur(); if (asking) return;   // blur: 설치한 뒤 ENTER가 이 버튼이 아니라 시작으로 가게
  asking = true; $('po-msg').textContent = '설치 창을 여는 중입니다…';
  install().then((r) => { asking = false; $('po-msg').textContent = r === 'accepted' ? '설치하는 중입니다…' : PO_MSG; if (!r && document.body.classList.contains('boot')) openHow(true); });
};
$('btn-ap-back').onclick = () => openHow(false);
for (const id of ['po-app', 'po-how']) $(id).addEventListener('click', (e) => e.stopPropagation());   // 설치 버튼과 안내를 누른 것으로는 TV가 켜지지 않는다
$('poweroff').onclick = () => {
  const b = document.body.classList;
  if (!b.contains('off')) return;
  if (howOpen()) { openHow(false); return; }
  const boot = b.contains('boot');
  b.remove('off', 'boot'); b.add('on'); sfx.initAudio(); sfx.suspendAudio(false);
  sfx.powerOn();   // 첫 접속도 클릭(사용자 입력)으로 켜므로 오디오가 풀려 켜지는 소리·타자 소리가 난다
  setTimeout(() => b.remove('on'), 1000); // tvon 애니메이션(.95s) 뒤 정리
  if (boot) setTimeout(() => openStory(true, !hasSave() && unlockedStage() === 1 ? () => start(null, 1) : null, true), 500); // 첫 접속: TV가 켜진 뒤 계약서. 이어 할 저장도 고를 단계도 없으면 서명하고 바로 1단계로 출근한다
};
// 브라우저는 첫 클릭·키 입력 전에는 소리를 막는다. 어떤 입력이든 처음 들어오면 오디오를 깨운다.
addEventListener('pointerdown', () => sfx.initAudio(), { once: true });
// ── 볼록 화면: 거래 화면은 배럴 필터(#crt-bend, SCREEN_BEND)와 베젤, CCTV는 베젤만(영상은 office.js 셰이더가 휜다). '매우 낮음' 화질에서는 끈다.
// 글자가 1픽셀씩 끊기지 않게 네 번 어긋나게 밀어 평균 내는 일은 crt.js updateBarrelMap이 한다.
// 필터는 그림만 옮기고 클릭 판정은 원래 자리에 남으므로, 보이는 위치의 마우스 입력을 원래 요소 위치로 옮겨 다시 보낸다.
function setBend() {
  const b = document.body.classList, on = !b.contains('lowfx') && !isPhone();   // 휴대폰 배치는 휘지 않는다(작은 글씨·손가락 위치가 어긋난다)
  b.toggle('bent-trade', on && (S.mode === 'trade' || b.contains('zooming'))); b.toggle('bent-cctv', on && S.mode === 'cctv'); b.toggle('bent-title', on && S.mode === 'title');
}
const bendK = () => (document.body.classList.contains('bent-trade') ? SCREEN_BEND : 0);
function bendSrc(x, y, k) {   // crt.js updateBarrelMap과 같은 식: 화면 (x,y)에 보이는 것은 원래 (x+dx, y+dy)에 있다
  const W = innerWidth, H = innerHeight, cx = (x / W) * 2 - 1, cy = (y / H) * 2 - 1, r2 = cx * cx + cy * cy;
  return [x + (cx * k * r2 * W) / 2, y + (cy * k * r2 * H) / 2];
}
function remapPointer(e) {
  const k = bendK();
  if (!k || (e.target && e.target.closest && e.target.closest('.overlay, #poweroff'))) return false; // 위에 뜬 창(일시정지·엔딩 등)은 휘지 않는다
  const [sx, sy] = bendSrc(e.clientX, e.clientY, k), t = document.elementFromPoint(sx, sy);
  if (t && !t.closest('#trade')) return false;
  e.stopImmediatePropagation(); if (e.cancelable && e.type !== 'pointermove' && e.type !== 'mousemove') e.preventDefault();
  if (!t) return true;
  const init = { bubbles: true, cancelable: true, composed: true, view: window, clientX: sx, clientY: sy, screenX: e.screenX, screenY: e.screenY, button: e.button, buttons: e.buttons, detail: e.detail,
    ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey };
  if (typeof PointerEvent !== 'undefined' && e instanceof PointerEvent) Object.assign(init, { pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary });
  if (e.type === 'pointerdown') {   // 기본 동작을 막았으니 포커스는 직접: 입력칸이면 포커스, 아니면 입력칸에서 빠져나온다
    if (t.matches('input, select, textarea')) t.focus(); else if (document.activeElement && document.activeElement.matches('input, textarea')) document.activeElement.blur();
  }
  t.dispatchEvent(new e.constructor(e.type, init));
  return true;
}
// 앞틀은 마우스를 따라 유리와 몇 픽셀 어긋난다: 고개를 움직여 두께 있는 모니터를 보는 느낌. 글자와 버튼은 움직이지 않는다
const still = matchMedia('(prefers-reduced-motion:reduce)');
addEventListener('mousemove', (e) => { if (e.isTrusted && (S.mode === 'trade' || S.mode === 'cctv' || S.mode === 'title') && !still.matches) $('bezel').style.transform = `scale(1.007) translate(${((0.5 - e.clientX / innerWidth) * 8).toFixed(1)}px,${((0.5 - e.clientY / innerHeight) * 5).toFixed(1)}px)`; }, { capture: true });
for (const type of ['pointerdown', 'pointerup', 'pointermove', 'mousedown', 'mouseup', 'mousemove', 'click', 'dblclick', 'contextmenu'])
  addEventListener(type, (e) => { if (e.isTrusted) remapPointer(e); }, { capture: true });
addEventListener('keydown', () => sfx.initAudio(), { once: true });
// 휴대폰에서 다른 앱에 다녀오면 소리가 한 번에 되살아나지 않을 때가 있다: 멈춘 채면 다음에 누를 때 다시 살린다(문고리 소리를 놓치면 숨을 수 없다)
for (const type of ['pointerup', 'keydown']) addEventListener(type, () => { if (!S.paused && !document.body.classList.contains('off') && !sfx.audioOn()) sfx.initAudio(); });
const inTitle = () => S.mode === 'title' && !$('title').classList.contains('hidden');
$('quality-t').onchange = (e) => { $('quality').value = e.target.value; $('quality').onchange({ target: e.target }); };
$('btn-mute-t').onclick = () => toggleMute();
$('btn-music-t').onclick = () => toggleMusic();
soundLabels();
$('btn-set-back').onclick = () => menuAct('settings');

addEventListener('keydown', (e) => {
  if (e.repeat && ['Enter', 'NumpadEnter', 'Space'].includes(e.code)) { e.preventDefault(); return; }   // 누르고 있는 동안 계약서·단계 선택·비밀 문서가 저절로 넘어가지 않게
  if (document.body.classList.contains('off')) {   // 꺼진 TV는 클릭·Enter로만 켠다
    if (howOpen() && e.code === 'Escape') openHow(false);
    else if ((e.code === 'Enter' || e.code === 'NumpadEnter') && !(e.target.closest && e.target.closest('#po-app,#po-how'))) $('poweroff').onclick();
    return;
  }
  if (zoomed()) { if (['Enter', 'Space', 'Escape'].includes(e.code)) { e.preventDefault(); zoomPaper(false); } return; }
  if (secretOpen()) { if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); closeSecret(); } return; }
  if (termsOpen()) { if (['Enter', 'NumpadEnter', 'Space', 'Escape'].includes(e.code)) { e.preventDefault(); openTerms(false); } return; }
  if (inTitle()) {
    const k = e.code, open = !$('t-set').classList.contains('hidden');
    if (storyOpen()) {
      if (k === 'Enter' || k === 'Space') { if (!(e.target && e.target.id === 'btn-sy-back')) { e.preventDefault(); if (storyTyping()) storyFinish(true); else if ($('t-story').classList.contains('forced')) storyOk(); else openStory(false); } }
      else if (k === 'Escape' && !$('t-story').classList.contains('forced')) openStory(false);
      return;
    }
    if (stageOpen()) {
      if (k === 'ArrowDown' || k === 'KeyS') { sfx.blip('buy'); stageSel(si + 1); }
      else if (k === 'ArrowUp' || k === 'KeyW') { sfx.blip('buy'); stageSel(si - 1); }
      else if (k === 'Enter' || k === 'Space') { if (!(e.target && e.target.id === 'btn-st-back')) { e.preventDefault(); if (!e.repeat) feedTape(si + 1); } }
      else if (k === 'Escape') openStages(false);
      return;
    }
    if (e.target && (e.target.type === 'range' || e.target.type === 'number') && k !== 'Escape') return; // 음량 슬라이더·숫자 칸 조작 중에는 메뉴 이동·단축키 안 함
    if (k === 'ArrowDown' || k === 'KeyS') { sfx.initAudio(); sfx.blip('buy'); menuSel(mi + 1); }
    else if (k === 'ArrowUp' || k === 'KeyW') { sfx.initAudio(); sfx.blip('buy'); menuSel(mi - 1); }
    else if (k === 'Enter' || k === 'Space') { if (!open && !(e.target && e.target.tagName === 'BUTTON' && e.target.closest('#t-set'))) { e.preventDefault(); menuAct(MENU[mi].dataset.act); } }
    else if (k === 'Escape' && open) menuAct('settings');
    else if (k === 'KeyM') toggleMute();
    else if (k === 'KeyB') toggleMusic();
    return;
  }
  if (e.repeat) return;   // 누르고 있으면 화면이 1초에 수십 번 뒤집힌다
  if ((e.ctrlKey || e.metaKey || e.altKey) && e.code !== 'KeyE' && e.code !== 'Escape') return;   // Ctrl+C·Ctrl+F 등은 브라우저의 것. E는 숙이려고 Ctrl을 미리 누른 채로도 숨고, ESC는 숙인 채로도 멈춘다
  // 입력칸은 모두 숫자 칸이라 글자 키는 늘 단축키다: 수량을 치고 Enter로 주문한 뒤에도(포커스가 칸에 남는다) E·SPACE·C가 바로 듣는다
  const typing = e.target && e.target.tagName === 'INPUT';
  if (['Space', 'KeyE', 'KeyC', 'KeyF', 'KeyT', 'KeyM', 'KeyB'].includes(e.code)) { e.preventDefault(); if (typing && !S.paused) e.target.blur(); }
  if (e.code === 'Escape') { if (!$('cmenu').classList.contains('hidden')) { closeMenu(); return; } if (peepSide && !S.paused) { setPeep(null); e.preventDefault(); return; } pause(!S.paused); e.preventDefault(); }
  else if (e.code === 'KeyM') toggleMute();
  else if (e.code === 'KeyB') toggleMusic();
  else if (e.code === 'Space') toggleLook();
  else if (e.code === 'KeyE') tryHide();
  else if (e.code === 'KeyC') toggleCctv();
  else if (e.code === 'KeyF') tryLock();
  else if (e.code === 'KeyT') answer();
  else if (S.mode === 'office' && S.phone.phase === 'call' && (e.code === 'Digit1' || e.code === 'Digit2')) { if (e.code === 'Digit1') accept(); else if (!S.paused) dropCall(); }
  else if (S.mode === 'cctv' && !typing && (e.code === 'Digit1' || e.code === 'ArrowLeft')) setCam('L');
  else if (S.mode === 'cctv' && !typing && (e.code === 'Digit2' || e.code === 'ArrowRight')) setCam('R');
});
function bendMaps() { if (isPhone()) return; updateBarrelMap(TEXT_BEND, 'crt-barrel', 1.05); updateBarrelMap(SCREEN_BEND, 'crt-bend'); drawBezel($('bezel')); }
addEventListener('resize', () => { fitUi(); bendMaps(); if (S.mode !== 'trade' && S.mode !== 'end') resize3d(); forceChart = true; });

initTape(initCrt());
office = createOffice($('gl'));
$('title').addEventListener('mousemove', (e) => office.look((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1));
// 사무실: 클릭할 수 있는 물체 위에서는 손가락 커서와 이름표
const HOVER = { phone: '전화기', clock: '벽시계', 'note-cal': '달력', 'note-badge': '사원증', 'note-tally': '벽에 그은 금', monitor: '거래 화면 [SPACE]', cctv: 'CCTV [C]', locker: '사물함에 숨기 [E]', doorL: '왼쪽 문 · 문구멍으로 보기', doorR: '오른쪽 문 · 문구멍으로 보기' };
let lastHover = null;
const hoverTip = (e) => {
  lastHover = e;
  const tip = $('h-hover'), gl = $('gl');
  const hit = S && !S.paused && S.mode === 'office' && e ? (peepSide ? 'peep' : office.pickAt(e.clientX, e.clientY)) : null;
  const txt = hit === 'peep' ? '클릭: 돌아가기' : hit === 'phone' && S.phone.phase ? (S.phone.phase === 'ring' ? '전화 받기 [T]' : '끊기 [2]') : HOVER[hit] || '';
  gl.style.cursor = txt ? 'pointer' : '';
  tip.textContent = txt; tip.style.display = txt ? '' : 'none';
  if (txt) { tip.style.left = e.clientX / uiZ + 16 + 'px'; tip.style.top = e.clientY / uiZ + 14 + 'px'; }
};
// 터치: 화면을 밀면 고개를 돌리고, 짧게 누르면 아래 click이 받는다. 터치 뒤에 브라우저가 흉내 내는 mousemove는 무시한다
let touching = false, drag = null, dragged = false;
$('gl').addEventListener('pointerdown', (e) => { touching = e.pointerType !== 'mouse'; dragged = false; drag = touching ? { id: e.pointerId, x: e.clientX, y: e.clientY, sum: 0 } : null; });
$('gl').addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.sum += Math.abs(dx) + Math.abs(dy);
  if (drag.sum > 10) dragged = true;
  if (dragged && !peepSide && (S.mode === 'office' || S.mode === 'hide')) office.lookBy(-dx / innerWidth, -dy / innerHeight);
});
for (const t of ['pointerup', 'pointercancel']) $('gl').addEventListener(t, () => { drag = null; });
$('gl').addEventListener('mousemove', (e) => { if (touching) return; office.look((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1); hoverTip(e); });
$('gl').addEventListener('mouseleave', () => hoverTip(null));
$('gl').addEventListener('click', (e) => {
  if (S.paused || S.mode !== 'office' || dragged) return;
  if (peepSide) { setPeep(null); return; }
  const hit = office.pickAt(e.clientX, e.clientY);
  if (hit === 'clock') { toast(`벽시계가 ${clockText(S.elapsedTime)}을 가리킨다.`); sfx.typeKey(); return; }
  if (hit && hit.startsWith('note-')) { toast(hit === 'note-tally' && S.phone.fast ? TRACES.notes.fresh : TRACES.notes[hit.slice(5)][(S.stage || 1) - 1]); sfx.typeKey(); return; }
  if (hit === 'phone') { if (S.phone.phase === 'ring') answer(); else if (S.phone.phase === 'call') dropCall(); else { toast(TRACES.notes.phone[(S.stage || 1) - 1]); sfx.typeKey(); } return; }
  if (hit === 'doorL' || hit === 'doorR') setPeep(hit[4]);
  else if (hit === 'monitor') setMode('trade'); else if (hit === 'locker') tryHide(); else if (hit === 'cctv') toggleCctv();
});

buildList(); renderTrade(true); showBest();
office.setFpsCap(30);
office.updateScreen(drawMini);
setMode('title');
bendMaps(); setMtab('order');
MENU[1].classList.toggle('dim', !hasSave()); installButton();
// 사이트에 들어오면 꺼진 TV(body.off.boot) 시작 화면: 클릭 또는 Enter로 켜지는 소리와 함께 켜지고 계약서가 나온다
let recSec = 0;
const recTime = () => dots($('rec-time'), 'REC ' + [recSec / 3600, (recSec / 60) % 60, recSec % 60].map((n) => String(Math.floor(n)).padStart(2, '0')).join(':'));
recTime(); dots($('vcr-ch'), 'VCR CH 03');
setInterval(() => { if (inTitle()) { recSec++; recTime(); } }, 1000);
requestAnimationFrame(frame);
window.__bm = { remapPointer, bendSrc, get state() { return S; }, get office() { return office; }, setMode, setPeep, start, odd: (k) => { oddClear(); ODD[k](); }, visit: (n) => { if (n !== undefined) visitIn = n; return visitT; }, step: (n) => handle(advance(S, n)), call: (k) => { if (S.mode !== 'office') setMode('office'); Object.assign(S.phone, { phase: 'call', offer: k, until: S.elapsedTime + (NO_DEAL.includes(k) ? CFG.PHONE.BREATH : CFG.PHONE.OFFER) }); sfx.handset(true); timers.voice = 0.6; timers.said = false; } }; // 디버그용. call('bet')처럼 부르면 그 전화를 바로 받은 상태가 된다(이름은 config.js CALLS)
