// 모든 밸런스 수치는 여기서만 조정한다. (기획서 v0.2 기본값)
export const CFG = {
  START_CASH: 10_000_000,
  GOAL_CASH: 20_000_000,
  GAME_SECONDS: 360,        // 실제 6분 = 게임 00:00~06:00 (게임 1시간 = 실제 1분)
  CANDLE_TICKS: 5,          // 5초 = 캔들 1개
  MAX_CANDLES: 100,
  TIME_SCALE: 1,            // 디버그용 배속

  FAKE_HINT_P: 0.25,        // 내부자 제보가 가짜일 확률: 뒤따르는 뉴스가 반대 방향(alt)으로 나온다
  SHORT_MARGIN: 1.5,        // 숏 증거금율: 진입 금액의 150%를 현금에서 묶는다 (손실 여유분 포함)
  FEE_RATE: 0.0015,         // 거래 수수료: 체결 금액(레버리지 포함 명목금액)의 0.15% (매수·매도·공매도·환매 모두)
  LIQ_WARN: 0.08,           // 청산가까지 8% 이내면 청산 경고
  MAX_LEV: 10,              // 레버리지 최대 배율 상한 (종목별 maxLev가 더 낮을 수 있다)
  LEV_INTEREST: 0.0015,     // 레버리지 이자: 매초 차입금의 0.15%가 쌓인다 (롱=차입금 증가, 숏=증거금 감소)
  BROKE_BELOW: 100_000,     // 총자산이 이 값 미만이면 '전 재산 상실' → 퉁퉁퉁사후르 습격
  DOOM_SECONDS: 3.5,        // 파산 후 습격까지(은신 불가)
  HIDE: { SECONDS: 5, COOLDOWN: 10 }, // 사물함 은신 지속 / 재사용 대기(초)

  // 퉁퉁퉁사후르 출현: 거래 중 무작위로 나타난다. 밤이 깊을수록 조금 더 자주·빨리 온다.
  // 좌/우 복도 중 한 곳에서 1(복도 끝) → 2(문 근처) → 3(문 앞) 순으로 접근. CCTV로 미리 볼 수 있다.
  MON: {
    FIRST_AT: 20,           // 이 시각(초) 이전에는 나타나지 않음
    MIN_GAP: 5,             // 복도에서 되돌아간 뒤 최소 대기(초)
    SEARCH_GAP: 12,         // 사무실을 뒤지고 떠난 뒤 최소 대기(초): 은신 대기시간보다 길어 '피할 수 없는 죽음'이 없게
    BASE_P: 0.04,           // 초당 출현 확률 (00:00)
    RAMP_P: 0.05,           // 06:00에 다다를수록 추가되는 초당 확률
    STEP_MIN: 3, STEP_MAX: 9, // 한 칸 이동 간격(초): 들쭉날쭉해서 도착 시각을 못 맞힌다
    SPEEDUP: 0.4,           // 06:00 무렵에는 이동 간격 40% 단축
    AMBUSH_P: 0.15,         // 복도 끝을 건너뛰고 문 근처(2)에서 바로 나타날 확률
    SKIP_P: 0.3,            // 한 칸을 건너뛰어 문 앞(3)으로 곧장 올 확률
    RETREAT_P: 0.25,        // 복도 끝(1)에서 되돌아갈 확률 (가짜 경보)
    RETREAT2_P: 0.15,       // 문 근처(2)에서 되돌아갈 확률
    GLITCH_P: 0.35,         // 접근 시 CCTV 신호가 끊겨 괴물이 안 보일 확률
    GLITCH_SEC: [3, 6],     // CCTV 신호 끊김 지속(초)
    DOOR_GRACE: [6, 10],    // 문 앞 도착 → 문을 여는 순간까지(초, 매번 무작위). 이 순간 사물함 안에 있어야 산다
    DOOR_CUE: 3.5,          // 문을 열기 이만큼 전: 노크가 멈추고 손잡이가 돌아간다(은신 신호)
    BURST: 0.9,             // 안 숨음: 출입문을 벌컥 연 뒤 덮치기까지(초)
    HEARD_OPEN: 1.0,        // 너무 일찍 숨음(노크 중 사물함 소리): 이만큼 뒤 출입문을 열고 들어온다
    HUNT: 1.8,              // 들어와서 곧장 사물함 앞까지 걸어오는 시간(초)
    LOCKER_BURST: 0.8,      // 사물함 철문을 벌컥 연 뒤 덮치기까지(초)
  },
};

export const STOCKS = [
  { sym: 'ORION', name: 'ORION', kind: '에너지 · 안정형', vol: 0.0035, base: 52_000, maxLev: 10 },
  { sym: 'NEXUS', name: 'NEXUS AI', kind: '성장형 · 뉴스 민감', vol: 0.008, base: 81_000, maxLev: 10 },
  { sym: 'HELIX', name: 'HELIX BIO', kind: '바이오 · 고변동', vol: 0.014, base: 34_000, risky: true, maxLev: 5 },
  { sym: 'TUNG', name: 'TUNG TUNG CORP', kind: '미등록 · 초고변동', vol: 0.02, base: 5_000, risky: true, special: true, maxLev: 3 },
];

// t: 실제 경과 초. alt: 직전 제보가 가짜일 때 대신 나오는 반대 뉴스. shock: 몇 틱에 걸쳐 pct 만큼 가격 이동. 
export const NEWS = [
  { t: 3, tag: 'sys', text: '[수칙] 06:00까지 현금 2,000만 원 이상을 만들고 살아서 탈출하세요.' },
  { t: 8, tag: 'sys', text: '[수칙] 마감 전에 직접 매도해야 합니다. 보유 주식은 자동 청산되지 않습니다.' },
  { t: 12, tag: 'sys', text: '[수칙] 퉁퉁퉁사후르는 무작위로 좌·우 복도에서 접근합니다. CCTV(C)로 확인하고, 문 앞에 오면 사물함(E)에 숨으세요.' },
  { t: 18, tag: 'hint', text: '[내부자] NEXUS AI 신제품 발표회 반응이 예상보다 뜨겁다는 소문.' },
  { t: 28, tag: 'news', text: 'NEXUS AI, 차세대 모델 공개… 기관 매수세 유입', shock: ['NEXUS', 0.24, 6], alt: { text: 'NEXUS AI, 신제품 발표 연기… 투자심리 위축', pct: -0.12 } },
  { t: 52, tag: 'hint', text: '[내부자] 에너지 보조금 확대안이 비공개 회의에 올라갔다.' },
  { t: 62, tag: 'news', text: 'ORION, 보조금 확대 수혜 기대감에 상승', shock: ['ORION', 0.15, 6], alt: { text: 'ORION, 보조금안 보류 소식에 하락', pct: -0.08 } },
  { t: 90, tag: 'horror', fx: 'drum', text: '[이상 뉴스] 01:30 건물 7층 CCTV가 연속으로 끊겼습니다. 어디선가 북소리가 들린다는 신고.' },
  { t: 98, tag: 'hint', text: '[내부자] NEXUS AI 회계 감사에서 문제가 발견됐다는 이야기가 있다.' },
  { t: 108, tag: 'news', text: 'NEXUS AI, 회계 의혹 보도에 급락', shock: ['NEXUS', -0.2, 5], alt: { text: 'NEXUS AI, 회계 의혹 해소… 안도 랠리', pct: 0.12 } },
  { t: 128, tag: 'hint', text: '[내부자] 과매도 구간이라 NEXUS 저가 매수가 몰리고 있다.' },
  { t: 138, tag: 'news', text: 'NEXUS AI, 낙폭 과대 인식에 강한 반등', shock: ['NEXUS', 0.3, 6], alt: { text: 'NEXUS AI, 반등 실패… 추가 하락', pct: -0.12 } },
  { t: 152, tag: 'hint', text: '[내부자] HELIX BIO 임상 3상 결과 발표가 임박했다.' },
  { t: 162, tag: 'news', text: 'HELIX BIO, 임상 3상 성공 소식에 급등', shock: ['HELIX', 0.4, 6], alt: { text: 'HELIX BIO, 임상 3상 결과 발표 연기에 급락', pct: -0.2 } },
  { t: 180, tag: 'horror', fx: 'drum', list: 'TUNG', text: '[속보] 03:00 미등록 종목 TUNG TUNG CORP 장외 상장. 정체불명의 계좌에서 매수가 쏟아집니다.' },
  { t: 195, tag: 'hint', text: '[내부자] TUNG 호가창에 이상한 규칙이 있다. 사면 누군가 쳐다보는 기분이다.' },
  { t: 205, tag: 'news', text: 'TUNG TUNG CORP, 이유 없는 폭등', shock: ['TUNG', 0.6, 6], alt: { text: 'TUNG TUNG CORP, 정체불명 매도 폭탄에 급락', pct: -0.3 } },
  { t: 225, tag: 'hint', text: '[내부자] TUNG 대주주가 물량을 정리한다는 말이 돈다.' },
  { t: 235, tag: 'news', text: 'TUNG TUNG CORP, 대주주 매도에 폭락', shock: ['TUNG', -0.4, 4], alt: { text: 'TUNG TUNG CORP, 대주주 매도설 부인… 반등', pct: 0.3 } },
  { t: 250, tag: 'hint', text: '[내부자] 마감 전 에너지 업종에 자금이 이동 중이다.' },
  { t: 260, tag: 'news', text: 'ORION, 업종 순환매에 추가 상승', shock: ['ORION', 0.13, 6], alt: { text: 'ORION, 차익 실현 매물에 하락', pct: -0.07 } },
  { t: 270, tag: 'horror', fx: 'drum', text: '[경고] 04:30 건물 전체 정전. 복도에서 규칙적인 발소리가 들립니다. 최종 투자를 결정하세요.' },
  { t: 278, tag: 'hint', text: '[내부자] NEXUS AI 대형 계약 서명이 임박했다.' },
  { t: 288, tag: 'news', text: 'NEXUS AI, 대형 계약 체결 발표', shock: ['NEXUS', 0.26, 6], alt: { text: 'NEXUS AI, 계약 무산 소식에 급락', pct: -0.13 } },
  { t: 305, tag: 'hint', text: '[내부자] HELIX BIO 임상 중단 가능성이 거론된다.' },
  { t: 315, tag: 'news', text: 'HELIX BIO, 임상 중단 우려에 급락', shock: ['HELIX', -0.35, 4], alt: { text: 'HELIX BIO, 임상 지속 결정… 안도 반등', pct: 0.2 } },
  { t: 330, tag: 'hint', text: '[내부자] TUNG, 마지막 불꽃. 하지만 문 두드리는 소리가 가까워진다.' },
  { t: 340, tag: 'news', text: 'TUNG TUNG CORP, 마지막 급등', shock: ['TUNG', 0.5, 5], alt: { text: 'TUNG TUNG CORP, 마지막 불꽃은 없었다… 급락', pct: -0.25 } },
  { t: 350, tag: 'sys', text: '[마감 임박] 보유 주식은 자동 청산되지 않습니다. 지금 매도하세요!' },
];
