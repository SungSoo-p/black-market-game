// 앱으로 설치하기와 전체 화면. 브라우저 탭, 설치한 앱, PC 설치 프로그램, 기기마다 다른 점은 여기서만 다루고 게임 규칙은 모른다.
// 설치 정보는 public/manifest.webmanifest, 인터넷 없이 켜기는 public/sw.js에 있다.
// manifest에 display:fullscreen을 적지 않은 이유: 안드로이드에서 숫자 자판이 닫힌 뒤 화면이 줄어든 채 남는다(크로미움 392925620). 보통 앱으로 설치하고 게임이 직접 전체 화면을 켠다.
const FULL_KEY = 'bm_full';   // '0'이면 창으로 한다. 고른 적이 없으면 어디서나 전체 화면
const STAND = matchMedia('(display-mode: standalone)'), TAB = matchMedia('(display-mode: browser)');
const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || ('standalone' in navigator && navigator.maxTouchPoints > 0);
const boxed = /KAKAOTALK|NAVER\(inapp|DaumApps|Instagram|FBAN|FBAV|Line\/|; wv\)/i.test(ua);   // 다른 앱 안에서 연 화면: 설치할 수 없다
// PC 설치 프로그램(desktop/)이 띄운 화면. 창과 전체 화면은 그 프로그램이 맡으므로 말로 부탁한다: full · window · quit
const host = window.__bmApp ? window.chrome.webview : null;
let hostFull = window.__bmApp === 'full';
export const canFull = !!host || (!!document.fullscreenEnabled && !ios);   // 아이폰은 설치하면 이미 주소창이 없고, 전체 화면을 켜면 닫기 단추가 화면을 덮는다
export const isFull = () => (host ? hostFull : !!document.fullscreenElement);

let inApp = !!host, want = true, locked = false, offer = null, came = null, on = null;   // want: 전체 화면으로 두고 싶은가 · locked: ESC를 게임이 받고 있다 · offer: 브라우저가 건네준 설치 창(한 번만 띄울 수 있다) · came: 그 창을 기다리는 쪽
const saved = () => { try { return localStorage.getItem(FULL_KEY); } catch { return null; } };
function look() {   // 설치한 앱 안인가. 전체 화면 중에는 어느 쪽도 아니라고 나오므로 앞의 답을 그대로 둔다. 설치를 마치면 보던 탭이 그대로 앱 창이 되기도 한다
  const was = inApp;
  if (host || STAND.matches || navigator.standalone) inApp = true; else if (TAB.matches) inApp = false;
  if (inApp !== was && on) on.onApp();
}
async function enter() {
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    if (navigator.keyboard && navigator.keyboard.lock) { await navigator.keyboard.lock(['Escape']); locked = isFull(); }   // ESC가 전체 화면을 끄지 않고 일시정지로 온다(길게 누르면 꺼진다)
  } catch { /* 막아 둔 브라우저에서는 창 그대로 한다 */ }
}
export function setFull(v) {
  want = v; try { localStorage.setItem(FULL_KEY, v ? '1' : '0'); } catch { /* 무시 */ }
  if (host) host.postMessage(v ? 'full' : 'window'); else if (v) enter(); else if (isFull()) document.exitFullscreen();
}
// 전체 화면은 사용자가 누른 순간에만 켤 수 있다(브라우저 규칙). 풀려 있으면 다음에 누를 때 켠다: 첫 화면에서 게임을 켤 때, 휴대폰에서 다른 앱에 다녀왔을 때. 밤이 흐르는 중에는 화면이 갑자기 바뀌지 않게 건드리지 않는다
function again(e) { if (!host && want && canFull && !isFull() && on.idle() && !(e.target.closest && e.target.closest('a,input,select,[data-full],#po-app,#po-how'))) enter(); }
export function quitApp() { if (host) host.postMessage('quit'); else if (inApp) window.close(); }   // 스스로 닫을 수 없는 곳(아이폰)에서는 꺼진 TV가 남는다

// ── 설치하기
export const canInstall = () => !inApp && location.protocol.startsWith('http') && window.top === window;
// 브라우저의 설치 창을 띄운다. 'accepted' · 'dismissed' · 띄울 창이 없거나 거절당하면 null(아이폰, 이미 설치함, 앱 안 브라우저 등: howTo로 안내한다)
export async function install() {
  const wait = Math.min(3500, 9000 - performance.now());   // 설치 창은 처음 들어온 지 2초쯤 뒤에 온다. 막 눌렀으면 조금 기다리고(누른 지 5초가 넘으면 띄울 수 없다), 한참 지났으면 오지 않을 것이다
  if (!offer && !boxed && wait > 0 && 'onbeforeinstallprompt' in window) await new Promise((r) => { came = r; setTimeout(r, wait); });
  came = null; if (!offer) return null;
  const o = offer; offer = null;
  try { await o.prompt(); return (await o.userChoice).outcome; } catch { return null; }
}
// 손으로 설치하는 차례. PC의 크롬·엣지 메뉴 이름은 159판의 한국어 파일(ko.pak)에서, 나머지는 각 도움말에서 2026년 12월에 확인했다
export function howTo() {
  const done = '이미 설치했다면 BLACK MARKET 아이콘으로 실행하세요.';
  if (boxed) return [['이 앱 안에서는 설치할 수 없습니다. 메뉴(⋮ 또는 ···)에서 [다른 브라우저로 열기]를 누릅니다.', `${ios ? '사파리' : '크롬이나 삼성 인터넷'}에서 다시 [앱으로 설치하고 시작]을 누릅니다.`], ''];
  if (ios) return [['[···]를 누르고 [공유]를 누릅니다. 공유 버튼이 바로 보이면 그것을 누릅니다.', '목록을 내려 [홈 화면에 추가]를 누릅니다.', '[웹 앱으로 열기]를 켠 채 [추가]를 누릅니다.'], '앱은 저장을 따로 합니다. 지금까지의 기록은 이 브라우저에 남습니다.'];
  if (/SamsungBrowser/.test(ua)) return [['주소창에 설치 아이콘이 있으면 그것을 누릅니다.', '없으면 메뉴(≡)에서 [현재 페이지 추가]를 누르고 [홈 화면]을 고릅니다.', '[추가]를 누릅니다.'], done];
  if (/Android/.test(ua)) return [['주소창 오른쪽의 메뉴(⋮)를 누릅니다.', '[홈 화면에 추가]를 누릅니다. [설치 및 바로가기 만들기]로 나오기도 합니다.', '[설치]를 누릅니다.'], done];
  if (/Edg\//.test(ua)) return [['주소창 오른쪽의 설치 아이콘을 누릅니다.', '없으면 메뉴(···) → [기타 도구] → [앱] → [이 사이트를 앱으로 설치]를 누릅니다.'], done];
  if (/Chrome\//.test(ua)) return [['주소창 오른쪽의 설치 아이콘을 누릅니다.', '없으면 메뉴(⋮) → [캐스팅, 저장, 공유] → [페이지를 앱으로 설치]를 누릅니다.'], done];
  if (/Safari\//.test(ua)) return [['화면 위 메뉴 막대에서 [파일] → [Dock에 추가]를 누릅니다.'], done];
  return [['크롬이나 엣지로 이 주소를 엽니다.', '거기서 [앱으로 설치하고 시작]을 누릅니다.'], ''];
}

// idle: 지금 화면이 바뀌어도 되는가 · onLeave: 전체 화면이 풀렸거나 다른 창으로 갔다 · onChange: 전체 화면이 바뀌었다 · onApp: 탭이 앱 창이 되었다(또는 그 반대) · onInstalled: 설치를 마쳤다
export function initApp(hooks) {
  want = saved() !== '0'; look(); on = hooks;   // 처음 한 번은 알리지 않는다: 아직 화면이 준비되지 않았다
  if (host) {
    host.addEventListener('message', (e) => {   // 프로그램이 알려 준다: 창이 바뀌었다(full · window), 다른 창으로 갔다(away)
      if (e.data === 'away') on.onLeave(); else { hostFull = e.data === 'full'; on.onChange(); }
    });
    addEventListener('keydown', (e) => { if ((e.code === 'F11' || (e.altKey && e.code === 'Enter')) && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); setFull(!isFull()); } }, true);
    return;
  }
  STAND.addEventListener('change', look); TAB.addEventListener('change', look);
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e; if (came) came(); });   // 브라우저의 설치 띠가 게임 버튼을 덮지 않게 하고, 첫 화면에서 누를 때 띄운다
  addEventListener('appinstalled', () => { offer = null; on.onInstalled(); });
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
