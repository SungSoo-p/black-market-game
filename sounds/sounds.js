// 소리 모음 페이지(docs/sounds.html): 게임의 효과음·배경음악을 버튼으로 들어 본다. src/audio.js를 그대로 쓰므로 소리를 바꾸면 npm run build로 다시 만든다.
import * as s from '../src/audio.js';
const rep = (fn, gap, n) => () => { for (let i = 0; i < n; i++) setTimeout(fn, i * gap); };
const G = [
  ['괴물 · 문 (숨을 타이밍)', [
    ['노크 (왼쪽 문, 녹음)', () => s.knock('L')], ['노크 (오른쪽 문, 녹음)', () => s.knock('R')],
    ['노크 → 멈춤 → 문고리 돌고 삐걱 → 쾅 (게임처럼, 1단계)', () => { rep(() => s.knock('L'), 2200, 3)(); setTimeout(() => s.handleOpen('L'), 6800); setTimeout(() => s.doorEnter('L'), 10200); }],
    ['숨을 신호: 문고리가 돌고 문이 삐걱 열림 (녹음)', () => s.handleOpen('L')],
    ['괴물이 들어와 문을 쾅 닫음 (녹음)', () => { s.handleOpen('L'); setTimeout(() => s.doorEnter('L'), 4500); }],
    ['괴물이 뒤지고 나감 (녹음)', () => s.doorLeave('L')],
    ['잠긴 문 덜컥 (문 잠그기에 막힘)', () => s.rattle('L')], ['문 잠그기 (F)', () => s.doorLock()], ['문 벌컥 (습격)', () => s.doorBurst()],
    ['발소리 멀리 (복도)', () => s.step(0.3)], ['발소리 가까이 ×4', rep(() => s.step(1), 900, 4)],
  ]],
  ['괴물 · 목소리', [['북소리', () => s.drum(1)], ['퉁퉁퉁 주문', () => s.tungChant()], ['속삭임', () => s.whisper()], ['부름 (문 앞 도착)', () => s.call()], ['웃음 (파산)', () => s.laugh()], ['으르렁', () => s.growl()], ['킁킁', () => s.sniff()], ['끌리는 소리', () => s.drag()]]],
  ['은신 · 습격', [['사물함 들어감 + 숨', () => s.hideSound()], ['사물함 앞에서 허리를 숙임', () => s.lean()], ['발톱이 바닥을 긁음 ×3', rep(() => s.claw(0.55), 900, 3)], ['은신 중 숨소리 ×3', rep(() => s.breath(), 2100, 3)], ['은신 중 사무실 발소리 ×6 (녹음)', rep(() => s.stepInside(1), 900, 6)], ['은신 중 발소리 사냥 ×6 (녹음)', rep(() => s.stepInside(1, true), 450, 6)], ['사물함에서 나옴', () => s.lockerOut()],
    ['사물함 벌컥 (들킴, 녹음)', () => s.lockerBurst()], ['비명 (녹음)', () => s.scream()], ['방망이 타격 (녹음)', () => s.batHit(false)], ['방망이 마지막 일격 (녹음)', () => s.batHit(true)],
    ['점프스케어 전체 (비명 + 방망이 세 번)', () => { s.scream(); [1150, 1800, 2450].forEach((t, i) => setTimeout(() => s.batHit(i === 2), t)); }], ['심장 박동', () => s.heart()]]],
  ['한밤중의 전화', [['벨 ×2', rep(() => s.ring(), 2700, 2)], ['수화기를 듦', () => s.handset(true)], ['수화기를 내려놓음', () => s.handset(false)], ['목소리', () => s.phoneVoice(2.4)], ['47번의 목소리', () => s.phoneVoice(1.4, true)], ['숨소리 ×2', rep(() => s.phoneBreath(), 2400, 2)], ['불이 꺼짐', () => s.lightsOut()], ['불이 켜짐', () => s.lightsOn()], ['그것을 불렀다', () => s.dread()], ['시계가 멎음', () => s.clockStop()], ['침묵(쉿)', () => s.shush()], ['사물함 문이 휨', () => s.bend()], ['옆 사무실', () => s.nextDoor()], ['그냥 돌아감', () => s.spared('L')], ['47번이 갚으러 옴 (06:00)', () => s.repaid('L')]]],
  ['거래', [['매수', () => s.blip('buy')], ['매도', () => s.blip('sell')], ['주문', () => s.blip('order')], ['체결', () => s.blip('fill')], ['오류', () => s.blip('err')], ['청산 경고', () => s.warnSound()], ['강제 청산', () => s.liquidated()], ['뉴스', () => s.news()], ['차임', () => s.chime()], ['TUNG 상장', () => s.listing()]]],
  ['화면 · 메뉴', [['CCTV 잡음', () => s.staticBurst()], ['CCTV 신호 끊김', () => s.signalLost()], ['비디오 재생', () => s.tapeIn()], ['비디오 되감기', () => s.rewind(1.1)], ['TV 전원 켜기', () => s.powerOn()], ['TV 전원 끄기', () => s.powerOff()], ['계약서 타자', rep(() => s.typeKey(), 45, 20)], ['서명 (쓱쓱쓱)', () => s.penSign()], ['게임 시작', () => s.startSound()], ['성공 (CLEAR)', () => s.winSound()], ['실패', () => s.loseSound()], ['조간이 떨어짐', () => s.newspaper()]]],
  ['배경음악', [['타이틀', () => s.setBgm('title')], ['거래 화면', () => s.setBgm('trade')], ['사무실', () => s.setBgm('office')], ['문 앞 긴장', () => s.setBgm('door')], ['새벽 (마감 임박)', () => s.setBgm('dawn')], ['■ 음악 정지', () => s.setBgm(null)]]],
];
const KEYS = ['knock', 'handle', 'slam', 'leave', 'scream', 'steps', 'bat', 'locker'];
const ready = () => KEYS.filter((k) => s.hasSample(k)).length;
function whenReady(fn, n = 0) { if (ready() === KEYS.length || n > 30) fn(); else setTimeout(() => whenReady(fn, n + 1), 50); }
const st = document.getElementById('st');
setInterval(() => { st.textContent = ready() === KEYS.length ? '녹음 소리 8개 준비됨' : `녹음 소리 준비 중 ${ready()}/8 (아무 버튼이나 누르면 시작)`; }, 200);
const root = document.getElementById('app');
for (const [h, list] of G) {
  const sec = document.createElement('section'); sec.innerHTML = `<h2>${h}</h2>`;
  for (const [t, fn] of list) { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { s.initAudio(); whenReady(fn); }; sec.append(b); }
  root.append(sec);
}
const vol = (id, set) => { const el = document.getElementById(id), lb = document.getElementById(id + 'v'); el.oninput = () => { set(el.value / 100); lb.textContent = el.value + '%'; }; set(el.value / 100); };
vol('fx', s.setFxVolume); vol('bg', s.setMusicVolume);
(function loop() { s.audioTick(); requestAnimationFrame(loop); })();
