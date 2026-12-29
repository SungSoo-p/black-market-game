// 휴대폰·터치 지원. 화면 배치는 mobile.css, 여기는 기기 판별과 문구 바꾸기만 한다.
//   body.m     = 세로로 좁은 화면(휴대폰 배치)
//   body.touch = 손가락으로 조작하는 기기(키 이름 대신 터치 안내)
const PHONE = matchMedia('(max-width:500px), (max-width:820px) and (orientation:portrait)');
const TOUCH = matchMedia('(pointer:coarse)');
const LAND = matchMedia('(pointer:coarse) and (orientation:landscape) and (min-width:501px) and (max-height:500px)'); // 휴대폰을 눕힘: mobile.css가 '세로로 돌려 주세요'를 띄운다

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
  const cls = () => { document.body.classList.toggle('m', PHONE.matches); document.body.classList.toggle('touch', TOUCH.matches); };
  cls();
  if (TOUCH.matches) {
    const w = document.createTreeWalker(document.getElementById('app').parentElement, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { const n = w.currentNode; if (/^(SCRIPT|STYLE)$/.test(n.parentElement.tagName)) continue; const t = tt(n.data); if (t !== n.data) n.data = t; }
  }
  for (const q of [PHONE, TOUCH]) q.addEventListener('change', () => { cls(); onLayout(); });
  LAND.addEventListener('change', () => { if (LAND.matches) onLeave(); });
  // 다른 탭이나 다른 앱으로 가면 일시정지(PC도): 가려진 탭은 화면과 게임 시계가 멈추는데 소리만 흘러가서, 돌아오면 어긋나고 밀린 음표가 한꺼번에 터진다
  document.addEventListener('visibilitychange', () => { if (document.hidden) onLeave(); onAway(document.hidden); });
  // 숫자 자판이 닫힌 뒤 화면이 밀려 있지 않게 (iOS)
  addEventListener('focusout', () => { if (PHONE.matches) scrollTo(0, 0); });
}
