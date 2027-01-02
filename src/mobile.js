// 휴대폰·터치 지원. 화면 배치는 mobile.css, 여기는 기기 판별과 문구 바꾸기만 한다.
//   body.m     = 휴대폰 배치(세로로 좁은 화면, 또는 눕힌 휴대폰)
//   body.land  = 그중 눕힌 휴대폰: 위아래가 짧아 칸을 옆으로 늘어놓는다
//   body.touch = 손가락으로 조작하는 기기(키 이름 대신 터치 안내)
import { UI_FIT } from './config.js';
const LYING = '(pointer:coarse) and (orientation:landscape) and (min-width:501px) and (max-width:1200px) and (max-height:500px)'; // 501px: 세로 화면에 자판이 올라와 납작해진 것과 가른다 · 1200px: 화면 배율을 작게 쓰는 큰 휴대폰까지. 더 넓은 태블릿은 자판이 올라와 낮아져도 PC 배치 그대로
const LAND = matchMedia(LYING);
const PHONE = matchMedia('(max-width:500px), (max-width:820px) and (orientation:portrait), ' + LYING);
const TOUCH = matchMedia('(pointer:coarse)');

// 큰 화면 자동 확대: #app에 CSS zoom(--z)을 건다. uiZ 배로 커진 안쪽은 창이 innerWidth / uiZ인 것과 같다(브라우저 확대와 같은 셈).
// 마우스 좌표와 getBoundingClientRect는 늘 창 기준이라, 안쪽에 px로 적을 때만 uiZ로 나눈다. 3D 그림은 확대와 상관없이 창 크기 그대로 그려 또렷하다
// 크롬 계열 128부터만: 그전 버전과 사파리는 확대한 안쪽의 좌표를 다르게 알려 주고, 파이어폭스는 휨 필터를 확인하지 못했다. 나머지는 1(이전과 같다)
export let uiZ = 1;
const ZOOMS = 'currentCSSZoom' in Element.prototype && !!navigator.userAgentData;
export function fitUi() {
  uiZ = ZOOMS && !PHONE.matches ? Math.max(1, Math.min(innerWidth / UI_FIT.W, innerHeight / UI_FIT.H)) : 1;
  document.documentElement.style.setProperty('--z', uiZ);
}

export const isPhone = () => PHONE.matches;
export const isTouch = () => TOUCH.matches;

// 터치 기기에서는 문구의 키 이름([ENTER], (C) 등)을 빼고 '클릭'을 '터치'로 바꾼다
export function tt(s) {
  if (!TOUCH.matches) return s;
  return s.replace(/클릭 또는 ENTER로 /g, '화면을 터치해 ')
    .replace(/ ?\[(?:ENTER|ESC|SPACE|[A-Z12])\]/g, '').replace(/\((?:SPACE|[CEF])\)/g, '')
    .replace(/, C는 CCTV/g, ', 복도 영상은 CCTV 버튼').replace(/문은 F로/g, '문은')
    .replace(/클릭/g, '터치');
}

// index.html에 적힌 글자도 한 번 바꾼다 (계약서 원문을 읽어 두기 전에 부른다)
export function initMobile({ onLayout, onLeave, onAway }) {
  const cls = () => { for (const [k, q] of [['m', PHONE], ['land', LAND], ['touch', TOUCH]]) document.body.classList.toggle(k, q.matches); };
  cls(); fitUi();
  if (TOUCH.matches) {
    const w = document.createTreeWalker(document.getElementById('app').parentElement, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { const n = w.currentNode; if (/^(SCRIPT|STYLE)$/.test(n.parentElement.tagName)) continue; const t = tt(n.data); if (t !== n.data) n.data = t; }
  }
  for (const q of [PHONE, LAND, TOUCH]) q.addEventListener('change', () => { cls(); onLayout(); });   // 게임 중에 휴대폰을 돌려도 멈추지 않고 배치만 바꾼다
  // 다른 탭이나 다른 앱으로 가면 일시정지(PC도): 가려진 탭은 화면과 게임 시계가 멈추는데 소리만 흘러가서, 돌아오면 어긋나고 밀린 음표가 한꺼번에 터진다
  document.addEventListener('visibilitychange', () => { if (document.hidden) onLeave(); onAway(document.hidden); });
  // 숫자 자판이 닫힌 뒤 화면이 밀려 있지 않게 (iOS)
  addEventListener('focusout', () => { if (PHONE.matches) scrollTo(0, 0); });
}
