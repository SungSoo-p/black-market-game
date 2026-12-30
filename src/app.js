// 앱으로 설치하기와 전체 화면. 브라우저 탭, 설치한 앱, 기기마다 다른 점은 여기서만 다루고 게임 규칙은 모른다.
// 설치 정보는 public/manifest.webmanifest, 인터넷 없이 켜기는 public/sw.js에 있다.
// manifest에 display:fullscreen을 적지 않은 이유: 안드로이드에서 숫자 자판이 닫힌 뒤 화면이 줄어든 채 남는다(크로미움 392925620). 보통 앱으로 설치하고 게임이 직접 전체 화면을 켠다.
const FULL_KEY = 'bm_full';   // '1' 켬 · '0' 끔. 고른 적이 없으면 설치한 앱은 켬, 브라우저 탭은 끔
const STAND = matchMedia('(display-mode: standalone)'), TAB = matchMedia('(display-mode: browser)');
const ios = 'standalone' in navigator && navigator.maxTouchPoints > 0;
export const canFull = !!document.fullscreenEnabled && !ios;   // 아이폰은 설치하면 이미 주소창이 없고, 전체 화면을 켜면 닫기 단추가 화면을 덮는다
export const isFull = () => !!document.fullscreenElement;

let inApp = false, want = false, locked = false, on = null;   // want: 전체 화면으로 두고 싶은가 · locked: ESC를 게임이 받고 있다
const saved = () => { try { return localStorage.getItem(FULL_KEY); } catch { return null; } };
function look() {   // 설치한 앱 안인가. 전체 화면 중에는 어느 쪽도 아니라고 나오므로 앞의 답을 그대로 둔다. 설치를 마치면 보던 탭이 그대로 앱 창이 되기도 한다
  const was = inApp;
  if (STAND.matches || navigator.standalone) inApp = true; else if (TAB.matches) inApp = false;
  if (inApp !== was) want = (saved() || (inApp ? '1' : '0')) === '1';
}
async function enter() {
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    if (navigator.keyboard && navigator.keyboard.lock) { await navigator.keyboard.lock(['Escape']); locked = isFull(); }   // ESC가 전체 화면을 끄지 않고 일시정지로 온다(길게 누르면 꺼진다)
  } catch { /* 막아 둔 브라우저에서는 창 그대로 한다 */ }
}
export function setFull(v) {
  want = v; try { localStorage.setItem(FULL_KEY, v ? '1' : '0'); } catch { /* 무시 */ }
  if (v) enter(); else if (isFull()) document.exitFullscreen();
}
// 전체 화면은 사용자가 누른 순간에만 켤 수 있다(브라우저 규칙). 켜 두기로 했는데 풀려 있으면 다음에 누를 때 다시 켠다: 앱을 막 켰을 때, 휴대폰에서 다른 앱에 다녀왔을 때. 밤이 흐르는 중에는 화면이 갑자기 바뀌지 않게 건드리지 않는다
function again(e) { if (want && canFull && !isFull() && on.idle() && !(e.target.closest && e.target.closest('a,input,select,[data-full]'))) enter(); }
export function quitApp() { if (inApp) window.close(); }   // 스스로 닫을 수 없는 곳(아이폰)에서는 꺼진 TV가 남는다

// idle: 지금 화면이 바뀌어도 되는가 · onLeave: 전체 화면이 풀렸다 · onChange: 단추 글자를 고칠 때
export function initApp(hooks) {
  on = hooks; want = saved() === '1'; look(); STAND.addEventListener('change', look); TAB.addEventListener('change', look);
  addEventListener('click', again, true);
  addEventListener('keydown', (e) => { if (['Enter', 'NumpadEnter', 'Space'].includes(e.code)) again(e); }, true);
  document.addEventListener('fullscreenchange', () => {
    if (!isFull()) {
      if (locked && document.hasFocus()) want = false;   // ESC를 길게 누르거나 F11로 일부러 나갔다: 이번에는 창으로 둔다. ESC를 받지 못하는 브라우저에서는 일시정지하려고 누른 것과 구별되지 않아 다시 켠다
      locked = false; on.onLeave();
    }
    on.onChange();
  });
  // 개발 서버와 파일을 더블클릭해 연 것(file:)에는 쓰지 않는다. 삼성 인터넷은 이것이 있어야 설치를 권한다
  if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol.startsWith('http')) addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => { /* 없어도 게임은 된다 */ }));
}
