// 고정 시점 1인칭 사무실 + 복도 + 괴물 1종. 장면은 한 번만 만들어 재사용한다.
// 사실감: 절차적 텍스처 + PBR 재질 + 톤매핑 + 가짜 볼류메트릭(빛 번짐·빛 기둥) + 가짜 바닥 그림자 + 먼지. 실시간 그림자·후처리 패스 없음.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { makeTextures, radial, beam } from './textures.js';
import { Merger, M, boxGeo, tint } from './mesh-util.js';
import { createMonster, FOOT_RAYS } from './monster.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TRACES } from './config.js';

const CAM_HOME = new THREE.Vector3(0, 1.4, 1.4);
const LOCKER_X = 1.2;
const FOOT = [0.22, 0.44], FOOT_MID = 0.075;   // 발자국 판 크기(여백 포함)와 발목에서 판 가운데까지. 두 발 간격 ±0.13과 사물함 앞 자리도 괴물이 들여다볼 때 선 발과 같다
const CAM_LOCKER = new THREE.Vector3(LOCKER_X, 1.5, -3.6); // 사물함 안쪽 (앞면 z=-3.445)
const CROUCH_Y = 0.25;                          // 사물함에서 숙였을 때 눈높이(아래 환기구)
const DOOR_X = { L: -3, R: 3 };                 // 양 옆 문(복도) 중심 x
const MON_Z = [0, -17, -10, -4.7];
const FOG = 0.085, CCTV_FOG = 0.045;             // 안개 밀도. CCTV는 옅게 해 약 17m 떨어진 문 앞 실루엣이 보이게 한다(0.085면 87%, 0.045면 44% 가려짐)
const CCTV_LAMP_Z = -9, CCTV_LAMP = 2.4;                        // CCTV(IR) 조명 위치: 카메라(문 위) 앞쪽. 복도 끝의 괴물은 setIR의 자체 발광으로 보인다
const CCTV_Z = [0, -12.6, -8.9, -5.45];           // CCTV에 비출 때의 단계별 위치: 복도 끝은 실제(-17)보다 당겨 알아볼 수 있게, 문 앞은 실제 자리(-4.7)가 카메라 바로 밑이라 조금 뒤로
// CCTV 카메라: 문 위 천장에서 복도 끝을 본다. 괴물이 다가올수록 커지고, 문 앞에서는 화면을 채운다
const aimCctv = (cam, side) => { cam.position.set(DOOR_X[side] - 0.32, 2.5, -4.35); cam.lookAt(DOOR_X[side] - 0.04, 0.85, -9); }; // 천장 구석: 가운데에 두면 매달린 전등이 복도 끝 괴물을 가린다
const V = (x, y, z) => new THREE.Vector3(x, y, z);               // 괴물 단계별 복도 위치 (1 복도 끝, 2 문 근처, 3 문 앞)
const TIP_SPOT = { L: V(DOOR_X.L, 2.38, -3.95), R: V(DOOR_X.R, 2.38, -3.95), cctv: V(-1.62, 1.45, -3.4) }; // 첫 노크 아이콘 자리: 양쪽 문 바로 위(문틈의 얼굴을 가리지 않게), 작은 TV 위

export function createOffice(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'low-power' });
  renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92; // 영화 같은 명암 (후처리 패스 아님)
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x030505);
  scene.fog = new THREE.FogExp2(0x030505, FOG);
  const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.05, 40);

  // ── 재질: 절차적 텍스처 + PBR(MeshStandard). 같은 재질의 정적 조각은 Merger로 합쳐 Draw Call을 줄인다.
  const T = makeTextures();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const wallM = std({ map: T.wallpaper.map, bumpMap: T.wallpaper.bump, bumpScale: 1.4, roughnessMap: T.wallpaper.rough, roughness: 1 });
  const wainM = std({ map: T.wainscot.map, bumpMap: T.wainscot.bump, bumpScale: 2.2, roughness: 0.62 });
  const trimM = std({ map: T.parquet.map, color: 0x8a7a6a, bumpMap: T.parquet.bump, bumpScale: 0.5, roughness: 0.55 });
  const floorM = std({ map: T.parquet.map, bumpMap: T.parquet.bump, bumpScale: 1.6, roughnessMap: T.parquet.rough, roughness: 1 });
  const ceilM = std({ map: T.ceiling.map, bumpMap: T.ceiling.bump, bumpScale: 1.5, roughness: 0.95 });
  const tileM = std({ map: T.tiles.map, bumpMap: T.tiles.bump, bumpScale: 2, roughnessMap: T.tiles.rough, roughness: 1 });
  const concM = std({ map: T.concrete.map, bumpMap: T.concrete.bump, bumpScale: 1.5, roughnessMap: T.concrete.rough, roughness: 1 });
  const metalM = std({ map: T.metal.map, bumpMap: T.metal.bump, bumpScale: 0.8, roughness: 0.55, metalness: 0.35 });
  const plasticM = std({ color: 0x17191b, roughness: 0.42 });
  const crtM = std({ color: 0x3a3830, roughness: 0.6, bumpMap: T.metal.bump, bumpScale: 0.3 });
  const fabricM = std({ color: 0x14181b, roughness: 0.95, bumpMap: T.concrete.bump, bumpScale: 0.6 });
  const paperM = std({ color: 0xb3ac98, roughness: 0.9, side: THREE.DoubleSide });
  const glassM = std({ color: 0x07101a, roughness: 0.06, metalness: 0.3, emissive: 0x0a1826 });
  const tubeM = std({ color: 0x000000, emissive: 0xdff3ea, emissiveIntensity: 2.2 });
  const corrTubeM = std({ color: 0x000000, emissive: 0x9fe8cf, emissiveIntensity: 2.4 });
  const cableM = std({ color: 0x0b0b0b, roughness: 0.45 });
  const doorM = std({ map: T.door.map, bumpMap: T.door.bump, bumpScale: 1.5, roughness: 0.6 });
  const brassM = std({ color: 0xa8873e, roughness: 0.3, metalness: 0.9 });
  const add = (blend) => ({ transparent: true, depthWrite: false, blending: blend ? THREE.AdditiveBlending : THREE.NormalBlending });

  const st = new Merger(); // 정적 장면 전체
  const box = (w, h, d, x, y, z, m, tile = 1, rx = 0, ry = 0, rz = 0) => st.add(boxGeo(w, h, d, tile), m, M(x, y, z, rx, ry, rz));
  const rbox = (w, h, d, r, x, y, z, m, rx = 0, ry = 0, rz = 0) => st.add(new RoundedBoxGeometry(w, h, d, 1, r), m, M(x, y, z, rx, ry, rz));
  const cylZ = (r, len, x, y, z, m) => st.add(new THREE.CylinderGeometry(r, r, len, 8, 1), m, M(x, y, z, Math.PI / 2));

  // ── 사무실 (x -4..4, z -4..2.5, 높이 3): 바닥·천장 + 벽지(상단) + 나무 판벽(하단 1m) + 몰딩
  box(8, 0.1, 6.5, 0, -0.05, -0.75, floorM, 1.2);
  box(8, 0.1, 6.5, 0, 3.05, -0.75, ceilM, 1.2);
  const wall = (w, h, d, x, y, z) => box(w, h, d, x, y, z, wallM, 1.1);
  wall(0.1, 3, 6.5, -4.05, 1.5, -0.75); wall(0.1, 3, 6.5, 4.05, 1.5, -0.75); wall(8.2, 3, 0.1, 0, 1.5, 2.55);
  wall(0.65, 3, 0.1, -3.725, 1.5, -4.05); wall(5.2, 3, 0.1, 0, 1.5, -4.05); wall(0.65, 3, 0.1, 3.725, 1.5, -4.05);
  wall(0.8, 0.8, 0.1, -3, 2.6, -4.05); wall(0.8, 0.8, 0.1, 3, 2.6, -4.05); // 문 위
  // 판벽: [가로 길이, 중심 x, 중심 z, 벽 방향(x축 벽=true)]
  for (const [len, cx, cz, side] of [[6.5, -3.98, -0.75, 1], [6.5, 3.98, -0.75, 1], [8, 0, 2.48, 0], [0.6, -3.7, -3.98, 0], [5.2, 0, -3.98, 0], [0.6, 3.7, -3.98, 0]]) {
    const W = (t) => (side ? [t, len] : [len, t]);
    const [w1, d1] = W(0.04); box(w1, 1.0, d1, cx, 0.5, cz, wainM, 1);
    const [w2, d2] = W(0.07); box(w2, 0.06, d2, cx, 1.03, cz, trimM, 1);        // 의자 몰딩
    const [w3, d3] = W(0.06); box(w3, 0.14, d3, cx, 0.07, cz, trimM, 1);        // 걸레받이
    const [w4, d4] = W(0.06); box(w4, 0.08, d4, cx, 2.96, cz, trimM, 1);        // 천장 몰딩
  }
  const frameM = std({ color: 0x1b1511, roughness: 0.75 }); // 문틀: 무늬 없는 어두운 나무 (마루 무늬가 돌담처럼 보이던 문제 방지)
  for (const cx of [-3, 3]) { // 문틀
    box(0.08, 2.3, 0.14, cx - 0.44, 1.15, -4.0, frameM, 1); box(0.08, 2.3, 0.14, cx + 0.44, 1.15, -4.0, frameM, 1);
    box(0.96, 0.1, 0.14, cx, 2.25, -4.0, frameM, 1);
    // 문선(케이싱): 문틀 앞으로 튀어나온 몰딩 + 바닥 문지방
    box(0.09, 2.38, 0.025, cx - 0.525, 1.19, -3.92, frameM, 1); box(0.09, 2.38, 0.025, cx + 0.525, 1.19, -3.92, frameM, 1);
    box(1.14, 0.1, 0.025, cx, 2.34, -3.92, frameM, 1); box(1.14, 0.025, 0.03, cx, 2.4, -3.915, frameM, 1);
    box(0.88, 0.018, 0.16, cx, 0.009, -4.0, brassM, 0);
    box(0.4, 0.15, 0.07, cx, 2.64, -3.965, plasticM, 0);                                     // 비상등(비상구 표지) 케이스
  }

  st.tag = 'room';   // 여기부터 형광등까지 사무실 안 소품: CCTV·문구멍·작은 TV(복도를 찍는 화면)에서는 보이지 않으니 그리지 않는다
  // ── 창문 (왼쪽 벽): 바깥은 어두운 밤 + 창틀·십자살 + 창턱, 아래 라디에이터
  st.add(new THREE.PlaneGeometry(1.3, 1.1), glassM, M(-3.995, 1.75, -0.8, 0, Math.PI / 2));
  box(0.08, 0.08, 1.46, -3.97, 2.34, -0.8, trimM); box(0.08, 0.08, 1.46, -3.97, 1.16, -0.8, trimM);
  box(0.08, 1.26, 0.08, -3.97, 1.75, -1.49, trimM); box(0.08, 1.26, 0.08, -3.97, 1.75, -0.11, trimM);
  box(0.04, 1.1, 0.04, -3.97, 1.75, -0.8, trimM); box(0.04, 0.04, 1.3, -3.97, 1.75, -0.8, trimM);
  box(0.2, 0.04, 1.55, -3.9, 1.11, -0.8, trimM); box(0.21, 0.02, 1.57, -3.895, 1.085, -0.8, trimM); // 창턱 + 아래 턱
  box(0.03, 0.02, 0.07, -3.93, 1.75, -0.8, brassM, 0);                                                // 창 잠금쇠
  // 블라인드: 위 레일 + 반쯤 내려온 비스듬한 살 + 줄
  box(0.07, 0.05, 1.36, -3.91, 2.29, -0.8, paperM, 0);
  for (let i = 0; i < 16; i++) box(0.055, 0.004, 1.3, -3.91, 2.24 - i * 0.034, -0.8 + (i === 15 ? 0.0 : 0), paperM, 0, 0, 0, 0.55 + (i % 3) * 0.04);
  box(0.06, 0.02, 1.32, -3.91, 1.71, -0.8, paperM, 0);                                                // 맨 아래 무거운 살
  for (const z of [-1.25, -0.35]) box(0.004, 0.6, 0.004, -3.885, 2.0, z, paperM, 0);                    // 사다리 줄
  box(0.004, 0.75, 0.004, -3.88, 1.9, -0.13, cableM, 0);                                              // 당김 줄
  // 라디에이터: 둥근 기둥 12개 + 다리 + 밸브
  for (let i = 0; i < 12; i++) st.add(new THREE.CylinderGeometry(0.032, 0.032, 0.6, 4, 1, true), metalM, M(-3.87, 0.42, -1.3 + i * 0.09, 0, 0, 0, 1.2, 1, 0.75));
  for (const z of [-1.3, -0.31]) box(0.06, 0.1, 0.04, -3.87, 0.05, z, metalM, 0.3);
  st.add(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 8), brassM, M(-3.87, 0.73, -0.18, Math.PI / 2));
  cylZ(0.025, 1.12, -3.87, 0.73, -0.8, metalM); cylZ(0.025, 1.12, -3.87, 0.11, -0.8, metalM);

  // ── 책상 + 서랍 + 의자 + 소품
  rbox(2.2, 0.05, 0.9, 0.01, -0.9, 0.76, -3.4, trimM);
  box(2.2, 0.012, 0.012, -0.9, 0.745, -2.952, plasticM, 0);                            // 상판 앞 모서리 마감띠
  box(0.04, 0.74, 0.84, 0.15, 0.37, -3.4, trimM, 1);                                      // 오른쪽: 판재 다리
  for (const z of [-3.77, -3.03]) box(0.05, 0.012, 0.06, 0.15, 0.006, z, plasticM, 0);   // 수평 조절 발
  box(2.1, 0.45, 0.025, -0.9, 0.5, -3.8, trimM, 1);
  box(0.45, 0.7, 0.78, -1.72, 0.39, -3.4, trimM, 1);                                     // 왼쪽: 서랍장
  box(0.43, 0.04, 0.74, -1.72, 0.02, -3.39, plasticM, 0);                                // 걸레받이(굽)
  for (const [y, h] of [[0.6, 0.19], [0.39, 0.19], [0.165, 0.22]]) {                       // 서랍 앞판 + 손잡이(막대 + 기둥 2개)
    box(0.41, h, 0.02, -1.72, y, -3.0, trimM, 1);
    box(0.13, 0.012, 0.012, -1.72, y + h / 2 - 0.045, -2.97, metalM, 0);
    for (const dx of [-0.055, 0.055]) box(0.01, 0.01, 0.025, -1.72 + dx, y + h / 2 - 0.045, -2.981, metalM, 0);
  }
  box(0.02, 0.02, 0.006, -1.72, 0.665, -2.988, brassM, 0);                                // 맨 위 서랍 열쇠 구멍
  for (const y of [0.49, 0.285]) box(0.42, 0.012, 0.004, -1.72, y, -2.989, plasticM, 0);   // 서랍 사이 틈
  rbox(0.9, 0.03, 0.28, 0.01, -0.7, 0.8, -3.12, plasticM);                       // 키보드
  st.add(new THREE.SphereGeometry(0.035, 8, 4), plasticM, M(-0.12, 0.795, -3.12, 0, 0, 0, 0.8, 0.45, 1.3)); // 마우스
  st.add(new THREE.CylinderGeometry(0.045, 0.04, 0.1, 8, 1, true), paperM, M(0.05, 0.835, -3.55)); // 머그컵
  for (const [x, z, r] of [[0.0, -3.15, 0.3], [-0.3, -3.6, -0.2], [0.12, -3.25, 0.9]]) st.add(new THREE.PlaneGeometry(0.21, 0.297), paperM, M(x, 0.787 + r * 0.001, z, -Math.PI / 2, 0, r));
  for (const [x, z, r] of [[-1.3, -2.4, 0.5], [0.4, -2.0, 2.1], [-2.6, -3.2, 1.2], [2.2, -2.7, 0.3], [-0.1, -1.2, 2.8]]) st.add(new THREE.PlaneGeometry(0.21, 0.297), paperM, M(x, 0.004, z, -Math.PI / 2, 0, r));
  // 사무용 의자 (책상 쪽을 향함). 괴물이 뒤지고 나가면 자리가 바뀌므로 따로 둔다: 재질 하나(정점 색)로 묶어 Draw Call 1
  const chX = -1.55, chZ = -2.3;
  const chair = new THREE.Group(); chair.position.set(chX, 0, chZ); scene.add(chair);
  {
    const cm = new Merger(), cM = std({ vertexColors: true, roughness: 0.8, metalness: 0.15, bumpMap: T.concrete.bump, bumpScale: 0.4 });
    const FAB = 0x14181b, MET = 0x4a5052, PLA = 0x17191b;
    const cb = (w, h, d, x, y, z, c, rx = 0, ry = 0, rz = 0) => cm.add(tint(boxGeo(w, h, d, 0), c), cM, M(x, y, z, rx, ry, rz));
    const cy = (r0, r1, h, seg, x, y, z, c, rx = 0, ry = 0, rz = 0) => cm.add(tint(new THREE.CylinderGeometry(r0, r1, h, seg), c), cM, M(x, y, z, rx, ry, rz));
    const cr = (w, h, d, r, x, y, z, rx = 0) => { const g = new RoundedBoxGeometry(w, h, d, 1, r); cm.add(tint(g.index ? g.toNonIndexed() : g, FAB), cM, M(x, y, z, rx)); };
    cr(0.5, 0.09, 0.48, 0.04, 0, 0.49, 0);                          // 방석 (두툼하고 둥근 모서리)
    cr(0.46, 0.6, 0.08, 0.04, 0, 0.9, 0.25, -0.12);                 // 등받이
    cb(0.06, 0.36, 0.02, 0, 0.6, 0.3, MET, -0.12);                  // 등받이 지지대
    cb(0.22, 0.05, 0.22, 0, 0.42, 0, MET);                          // 틸트 장치
    cy(0.022, 0.022, 0.3, 8, 0, 0.27, 0, MET);                      // 가스 실린더
    cy(0.034, 0.04, 0.16, 8, 0, 0.15, 0, PLA);                      // 실린더 덮개
    for (const s of [-1, 1]) { cb(0.03, 0.2, 0.05, s * 0.27, 0.58, 0.03, PLA); cb(0.06, 0.03, 0.27, s * 0.27, 0.69, 0, PLA); } // 팔걸이: 기둥 + 패드
    for (let i = 0; i < 5; i++) {                                    // 다섯 발 받침 + 바퀴
      const a = (i / 5) * Math.PI * 2;
      cb(0.3, 0.035, 0.045, Math.cos(a) * 0.15, 0.075, Math.sin(a) * 0.15, PLA, 0, -a, Math.sin(a) * 0.08);
      cy(0.026, 0.026, 0.024, 6, Math.cos(a) * 0.3, 0.026, Math.sin(a) * 0.3, PLA, 0, -a, Math.PI / 2);
    }
    cm.build(chair);
  }
  // 벽시계: 검은 플라스틱 케이스 + 누렇게 바랜 문자판(절차적 텍스처) + 볼록 유리 + 움직이는 바늘 3개 (setClock으로 시각을 맞춘다)
  const CK = [-0.7, 2.35];
  st.add(new THREE.CylinderGeometry(0.19, 0.185, 0.05, 20), plasticM, M(CK[0], CK[1], -3.975, Math.PI / 2));   // 케이스 몸통
  st.add(new THREE.TorusGeometry(0.176, 0.014, 4, 20), plasticM, M(CK[0], CK[1], -3.95));                       // 앞 테두리
  st.add(new THREE.CylinderGeometry(0.009, 0.009, 0.012, 12), brassM, M(CK[0], CK[1], -3.94, Math.PI / 2));     // 가운데 축
  const faceCv = document.createElement('canvas'); faceCv.width = faceCv.height = 256;
  {
    const g = faceCv.getContext('2d'), c = 128;
    const bg = g.createRadialGradient(c, c - 20, 10, c, c, 128); bg.addColorStop(0, '#e9e2cf'); bg.addColorStop(0.75, '#d6cdb4'); bg.addColorStop(1, '#a89c7e');
    g.fillStyle = bg; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(80,60,30,${Math.random() * 0.06})`; g.beginPath(); g.arc(Math.random() * 256, Math.random() * 256, Math.random() * 6, 0, 7); g.fill(); } // 얼룩
    g.strokeStyle = '#2a2620'; g.lineWidth = 2; g.beginPath(); g.arc(c, c, 118, 0, 7); g.stroke();
    for (let i = 0; i < 60; i++) {   // 분 눈금 · 시 눈금
      const a = (i / 60) * Math.PI * 2, big = i % 5 === 0, r0 = big ? 100 : 108;
      g.lineWidth = big ? 4.5 : 1.6; g.strokeStyle = '#1c1a16';
      g.beginPath(); g.moveTo(c + Math.sin(a) * r0, c - Math.cos(a) * r0); g.lineTo(c + Math.sin(a) * 115, c - Math.cos(a) * 115); g.stroke();
    }
    g.fillStyle = '#1c1a16'; g.font = 'bold 24px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let h = 1; h <= 12; h++) { const a = (h / 12) * Math.PI * 2; g.fillText(String(h), c + Math.sin(a) * 82, c - Math.cos(a) * 82 + 1); }
    g.font = '10px Georgia, serif'; g.fillStyle = '#5a5246'; g.fillText('QUARTZ', c, c + 42);
    const vg = g.createRadialGradient(c, c, 80, c, c, 128); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(30,20,5,0.35)'); g.fillStyle = vg; g.fillRect(0, 0, 256, 256);
  }
  const faceTex = new THREE.CanvasTexture(faceCv); faceTex.colorSpace = THREE.SRGBColorSpace; faceTex.anisotropy = 4;
  const clockFace = new THREE.Mesh(new THREE.CircleGeometry(0.17, 40), std({ map: faceTex, roughness: 0.75 }));
  clockFace.position.set(CK[0], CK[1], -3.948); scene.add(clockFace);
  // 바늘 3개는 메시 대신 문자판 캔버스에 1초마다 다시 그린다 (Draw Call -3)
  const faceBase = document.createElement('canvas'); faceBase.width = faceBase.height = 256; faceBase.getContext('2d').drawImage(faceCv, 0, 0);
  const drawHand = (g, a, len, tail, w, col) => {   // 끝이 뾰족한 잎 모양 바늘 (픽셀 단위, 0 = 12시)
    g.save(); g.translate(128, 128); g.rotate(a); g.fillStyle = col; g.beginPath();
    g.moveTo(-w * 0.6, tail); g.lineTo(w * 0.6, tail); g.lineTo(w, -len * 0.7); g.lineTo(0, -len); g.lineTo(-w, -len * 0.7); g.closePath(); g.fill(); g.restore();
  };
  let faceKey = -1;
  const drawFace = (min, sec) => {
    const g = faceCv.getContext('2d'); g.drawImage(faceBase, 0, 0);
    g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = 3; g.shadowOffsetX = 2; g.shadowOffsetY = 3;   // 바늘이 문자판에 드리우는 그림자
    drawHand(g, ((min / 720) % 1) * Math.PI * 2, 64, 13, 6.5, '#141414');
    drawHand(g, ((min / 60) % 1) * Math.PI * 2, 98, 16, 4.8, '#141414');
    drawHand(g, (sec % 60) / 60 * Math.PI * 2, 106, 26, 1.7, '#b01818');
    g.shadowColor = 'transparent'; g.fillStyle = '#8a6a2a'; g.beginPath(); g.arc(128, 128, 5, 0, 7); g.fill();   // 황동 축
    faceTex.needsUpdate = true;
  };
  const clockGlass = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 3, 0, Math.PI * 2, 0, Math.asin(0.172 / 0.5)),
    std({ color: 0xffffff, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.12, depthWrite: false }));
  clockGlass.rotation.x = Math.PI / 2; clockGlass.position.set(CK[0], CK[1], -3.95 - 0.5 * Math.cos(Math.asin(0.172 / 0.5))); scene.add(clockGlass);
  let clockMin = 0;
  // 서류 캐비닛 (사물함과 오른쪽 문 사이)
  rbox(0.5, 1.3, 0.6, 0.02, 2.05, 0.65, -3.68, metalM);
  for (const y of [1.08, 0.66, 0.24]) {                                                     // 서랍 앞판 + 이름표 + 손잡이
    box(0.45, 0.39, 0.018, 2.05, y, -3.371, metalM, 0.5);
    box(0.09, 0.04, 0.006, 2.05, y + 0.12, -3.36, brassM, 0); box(0.07, 0.025, 0.004, 2.05, y + 0.12, -3.357, paperM, 0);
    box(0.14, 0.022, 0.025, 2.05, y + 0.02, -3.352, metalM, 0.2);
  }
  for (const y of [0.45, 0.87, 1.285]) box(0.46, 0.014, 0.004, 2.05, y, -3.361, plasticM, 0); // 서랍 사이 틈

  // ── 형광등 (천장): 금속 틀 + 발광관
  // 천장 형광등 기구: 금속 몸체 + 비스듬한 반사판 + 형광관 2개(양 끝 소켓, 끝이 검게 탄 관) + 가로 루버
  box(1.42, 0.06, 0.36, 0, 2.97, -1, metalM, 0.5);                                         // 몸체 (천장에 붙음)
  for (const s of [-1, 1]) box(1.36, 0.008, 0.12, 0, 2.905, -1 + s * 0.13, metalM, 0.5, s * 0.75);   // 반사판 (안쪽으로 기울어짐)
  for (const s of [-1, 1]) box(0.02, 0.07, 0.36, s * 0.7, 2.91, -1, metalM, 0.5);          // 양 끝 마구리
  for (const z of [-1.055, -0.945]) {
    st.add(new THREE.CylinderGeometry(0.016, 0.016, 1.2, 8), tubeM, M(0, 2.895, z, 0, 0, Math.PI / 2));   // 형광관
    for (const s of [-1, 1]) {
      st.add(new THREE.CylinderGeometry(0.0165, 0.0165, 0.05, 8), cableM, M(s * 0.575, 2.895, z, 0, 0, Math.PI / 2)); // 끝이 검게 탄 부분
      box(0.04, 0.05, 0.05, s * 0.665, 2.9, z, plasticM, 0);                                            // 소켓
    }
  }
  for (let i = -2; i <= 2; i++) box(0.012, 0.035, 0.34, i * 0.27, 2.885, -1, metalM, 0.5);  // 가로 루버
  st.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0.5, 3.0, -1.1), V(0.62, 2.55, -1.2), V(0.7, 2.3, -1.25)]), 10, 0.008, 4), cableM); // 늘어진 전선

  st.tag = 'core';
  // ── 복도 2개: 젖은 콘크리트 바닥, 더러운 타일 벽, 배관·늘어진 전선·잔해, 중간 형광등 (이미지 1 분위기)
  for (const cx of [-3, 3]) {
    box(1.2, 0.1, 17.8, cx, -0.05, -13.1, concM, 1.2); // 복도는 벽 뒤(z<-4.2)에서 시작: 벽면과 겹쳐 타일이 비쳐 보이던 문제 방지
    box(1.2, 0.1, 17.8, cx, 2.85, -13.1, metalM, 1.5);
    box(0.1, 2.8, 17.8, cx - 0.6, 1.4, -13.1, tileM, 1); box(0.1, 2.8, 17.8, cx + 0.6, 1.4, -13.1, tileM, 1);
    box(1.3, 2.8, 0.1, cx, 1.4, -22, tileM, 1);
    box(0.8, 2.1, 0.05, cx, 1.05, -21.93, metalM, 1);                                    // 끝의 철문
    st.tag = 'hall'; cylZ(0.05, 18, cx - 0.42, 2.66, -13, metalM); cylZ(0.03, 18, cx + 0.38, 2.7, -13, metalM); cylZ(0.022, 18, cx + 0.28, 2.74, -13, metalM); st.tag = 'core'; // 천장 배관
    box(0.3, 0.06, 0.9, cx, 2.78, -14, metalM, 0.5); box(0.08, 0.02, 0.8, cx, 2.745, -14, corrTubeM, 0); // 형광등
    box(0.3, 0.06, 0.9, cx + 0.15, 2.35, -8, metalM, 0.5, 0.5, 0, 0.6);                      // 떨어져 매달린 등
    box(0.6, 0.02, 0.6, cx + 0.2, 0.28, -11, ceilM, 0.6, 0.9, 0, 0.3);                       // 떨어진 천장판
    // 사실감: 벽 아래 걸레받이(어두운 타일 띠), 배관 고정 브래킷, 양옆의 닫힌 철문(문틀·손잡이·번호판), 끝 철문의 문틀·밀대
    st.tag = 'hall';   // 여기부터 복도 디테일: 괴물이 사무실에 보이는 동안은 그리지 않는다(삼각형 상한)
    for (const s of [-1, 1]) box(0.02, 0.15, 17.8, cx + s * 0.545, 0.075, -13.1, plasticM, 0);
    for (let z = -5; z >= -21; z -= 2) box(0.9, 0.03, 0.04, cx - 0.02, 2.75, z, metalM, 0);
    for (const [s, z] of [[-1, -9.5 - (cx > 0 ? 1.5 : 0)], [1, -16 + (cx > 0 ? 1 : 0)]]) {
      const wx = cx + s * 0.545;
      box(0.03, 2.0, 0.8, wx, 1.0, z, metalM, 1);                                            // 문짝
      box(0.05, 2.1, 0.06, wx, 1.05, z - 0.43, frameM, 0); box(0.05, 2.1, 0.06, wx, 1.05, z + 0.43, frameM, 0); box(0.05, 0.06, 0.92, wx, 2.08, z, frameM, 0);
      box(0.05, 0.025, 0.12, wx - s * 0.03, 1.0, z + 0.28, brassM, 0);                       // 손잡이
      box(0.012, 0.08, 0.16, wx - s * 0.02, 1.6, z, paperM, 0);                               // 번호판
    }
    box(0.06, 2.2, 0.06, cx - 0.43, 1.1, -21.9, frameM, 0); box(0.06, 2.2, 0.06, cx + 0.43, 1.1, -21.9, frameM, 0); box(0.92, 0.06, 0.06, cx, 2.15, -21.9, frameM, 0);
    box(0.6, 0.04, 0.05, cx, 1.0, -21.88, brassM, 0);                                         // 끝 철문 밀대
    for (let i = 0; i < 3; i++) { // 천장에서 늘어진 전선
      const z0 = -6 - i * 5.2 - (cx > 0 ? 1.3 : 0), x0 = cx - 0.3 + i * 0.25;
      st.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(x0, 2.8, z0), V(x0 + 0.05, 1.9 + i * 0.15, z0 - 1.1), V(x0 + 0.1, 2.8, z0 - 2.4)]), 10, 0.012, 4), cableM);
    }
    for (let i = 0; i < 7; i++) { // 바닥 잔해
      const z = -5.5 - i * 2.3 - (cx > 0 ? 0.9 : 0), sx = (i % 2 ? 1 : -1) * 0.38;
      st.add(new THREE.DodecahedronGeometry(0.06 + (i % 3) * 0.05), i % 2 ? concM : ceilM, M(cx + sx, 0.03, z, i, i * 2, 0, 1.4, 0.45, 1));
    }
    st.tag = 'core';
  }

  // ── 가짜 바닥 그림자 (실시간 그림자 대신 반투명 원판)
  const shadowM = new THREE.MeshBasicMaterial({ map: radial('rgba(0,0,0,0.8)', 'rgba(0,0,0,0)'), ...add(false) });
  for (const [x, z, w, d] of [[-0.9, -3.4, 2.8, 1.4], [LOCKER_X, -3.7, 1.2, 0.9], [2.05, -3.68, 0.9, 0.9], [-3.85, -0.8, 0.5, 1.6]]) st.add(new THREE.PlaneGeometry(w, d), shadowM, M(x, 0.006, z, -Math.PI / 2));
  // 천장 격자 틀(T-bar)은 눈에 거슬려 뺐다(2026-12-16, 사용자 요청). 천장은 석고 흡음 텍스처만 쓴다.
  // 가짜 앰비언트 오클루전: 벽과 바닥·천장이 만나는 곳, 방 모서리를 어둡게 (어두운 쪽 = 판의 +y)
  const aoCv = document.createElement('canvas'); aoCv.width = 4; aoCv.height = 64;
  { const g = aoCv.getContext('2d'), gr = g.createLinearGradient(0, 64, 0, 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.25)'); gr.addColorStop(1, 'rgba(0,0,0,0.62)'); g.fillStyle = gr; g.fillRect(0, 0, 4, 64); }
  const aoM = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(aoCv), ...add(false) });
  const I = M(0, 0, 0);
  for (const [th, len] of [[0, 8], [Math.PI / 2, 6.5], [-Math.PI / 2, 6.5], [Math.PI, 8]]) {   // [벽 방향(앞·왼·오른·뒤), 길이]
    const nx = Math.sin(th), nz = Math.cos(th);                   // 벽에서 방 쪽으로 (앞벽 th=0 → +z)
    const wx = th === 0 ? 0 : th === Math.PI ? 0 : th > 0 ? -4 : 4, wz = th === 0 ? -4 : th === Math.PI ? 2.5 : -0.75;
    const f = new THREE.PlaneGeometry(len, 0.55); f.rotateX(-Math.PI / 2); f.rotateY(th); f.translate(wx + nx * 0.275, 0.005, wz + nz * 0.275); st.add(f, aoM, I);   // 바닥 가장자리
    const cg = new THREE.PlaneGeometry(len, 0.6); cg.rotateX(Math.PI / 2); cg.rotateY(th + Math.PI); cg.translate(wx + nx * 0.3, 2.99, wz + nz * 0.3); st.add(cg, aoM, I); // 천장 가장자리
    const tw = new THREE.PlaneGeometry(len, 0.4); tw.rotateY(th); tw.translate(wx + nx * 0.06, 2.72, wz + nz * 0.06); st.add(tw, aoM, I);                               // 벽 윗부분
    for (const s of [-1, 1]) {                                                                                                                                       // 방 모서리 (세로)
      const v = new THREE.PlaneGeometry(3, 0.45); v.rotateZ(-s * Math.PI / 2); v.translate(s * (len / 2 - 0.225), 1.5, 0); v.rotateY(th);
      v.translate(wx + nx * 0.06, 0, wz + nz * 0.06); st.add(v, aoM, I);
    }
  }
  st.tag = 'hall';
  for (const cx of [-3, 3]) for (const s of [-1, 1]) {   // 복도 벽과 바닥·천장이 만나는 곳
    const f = new THREE.PlaneGeometry(17.8, 0.3); f.rotateX(-Math.PI / 2); f.rotateY(-s * Math.PI / 2); f.translate(cx + s * 0.4, 0.004, -13.1); st.add(f, aoM, I);
    const c = new THREE.PlaneGeometry(17.8, 0.3); c.rotateX(Math.PI / 2); c.rotateY(s * Math.PI / 2); c.translate(cx + s * 0.4, 2.795, -13.1); st.add(c, aoM, I);
  }
  st.tag = 'core';
  const staticMeshes = st.build(scene);
  // 디테일 끄기: hall = 복도 디테일, room = 사무실 안 디테일 (Merger가 room→core→hall 순서로 붙여 두었다)
  const setDetail = (room, hall) => { for (const m of staticMeshes) { const [a, b, n] = m.userData.r, s0 = room ? a : 0, e = hall ? b : n; m.geometry.setDrawRange(s0, e - s0); } };

  // ── 빛 번짐(스프라이트)과 빛 기둥(원뿔): 볼류메트릭 조명 흉내
  const glow = (color, x, y, z, s, o) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: radial('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), color, opacity: o, ...add(true) })); sp.position.set(x, y, z); sp.scale.set(s, s * 0.6, 1); scene.add(sp); return sp; };
  const cone = (color, x, y, z, r, h, o) => { const c = new THREE.Mesh(new THREE.ConeGeometry(r, h, 20, 1, true), new THREE.MeshBasicMaterial({ map: beam(), color, opacity: o, side: THREE.DoubleSide, forceSinglePass: true, ...add(true) })); c.position.set(x, y, z); scene.add(c); return c; };
  // ── 문 위 비상등: 빛나는 비상구 표지 + 문·바닥에 번지는 희미한 초록 빛 (실제 광원 대신 가산 합성 판 2장으로 흉내)
  const exitCv = document.createElement('canvas'); exitCv.width = 256; exitCv.height = 96;
  {
    const g = exitCv.getContext('2d');
    g.fillStyle = '#0b5a2a'; g.fillRect(0, 0, 256, 96);
    g.fillStyle = '#7dffb0'; g.fillRect(8, 8, 240, 80); g.fillStyle = '#0d6a32'; g.fillRect(14, 14, 228, 68);
    g.fillStyle = '#c8ffd9';   // 달리는 사람 (단순화)
    g.beginPath(); g.arc(46, 28, 7, 0, 7); g.fill();
    g.lineWidth = 7; g.lineCap = 'round'; g.strokeStyle = '#c8ffd9';
    g.beginPath(); g.moveTo(44, 38); g.lineTo(38, 58); g.lineTo(26, 72); g.moveTo(38, 58); g.lineTo(52, 66); g.lineTo(50, 78); g.moveTo(44, 42); g.lineTo(30, 48); g.moveTo(44, 42); g.lineTo(58, 50); g.stroke();
    g.fillRect(64, 22, 6, 54);   // 문
    g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('비상구', 160, 50);
  }
  const exitTex = new THREE.CanvasTexture(exitCv); exitTex.colorSpace = THREE.SRGBColorSpace;
  const exitM = new THREE.MeshBasicMaterial({ map: exitTex, color: 0xffffff });
  const washCv = document.createElement('canvas'); washCv.width = 128; washCv.height = 256;
  {
    const g = washCv.getContext('2d'), r = g.createRadialGradient(64, 0, 4, 64, 0, 250);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.18, 'rgba(255,255,255,0.55)'); r.addColorStop(0.6, 'rgba(255,255,255,0.12)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 256);
    g.globalCompositeOperation = 'destination-in';   // 좌우·아래 가장자리는 0으로: 판의 네모난 경계가 보이지 않게
    const h = g.createLinearGradient(0, 0, 128, 0); h.addColorStop(0, 'rgba(0,0,0,0)'); h.addColorStop(0.3, 'rgba(0,0,0,1)'); h.addColorStop(0.7, 'rgba(0,0,0,1)'); h.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = h; g.fillRect(0, 0, 128, 256);
    const v = g.createLinearGradient(0, 0, 0, 256); v.addColorStop(0, 'rgba(0,0,0,1)'); v.addColorStop(0.75, 'rgba(0,0,0,1)'); v.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = v; g.fillRect(0, 0, 128, 256);
  }
  const washM = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(washCv), color: 0x52e08c, opacity: 0.1, ...add(true) });
  const exitMg = new Merger();
  for (const cx of [-3, 3]) {
    exitMg.add(new THREE.PlaneGeometry(0.34, 0.11), exitM, M(cx, 2.64, -3.929));
    exitMg.add(new THREE.PlaneGeometry(1.4, 2.75), washM, M(cx, 1.3, -3.9));                         // 문·문틀에 번지는 빛 (위가 밝다)
    exitMg.add(new THREE.PlaneGeometry(1.3, 1.1), washM, M(cx, 0.008, -3.4, -Math.PI / 2));        // 문 앞 바닥 (벽 쪽이 밝다)
  }
  const exitMeshes = exitMg.build(scene);
  const lampGlow = glow(0xd8f0e6, 0, 2.86, -1, 2.4, 0.3), lampCone = cone(0xcfe8dc, 0, 1.5, -1, 1.7, 2.9, 0.022);
  const hallFx = { L: [], R: [] };   // 복도 전용 빛 번짐·빛 기둥 (쪽마다)
  for (const [k, cx] of [['L', -3], ['R', 3]]) hallFx[k].push(glow(0x9fe8cf, cx, 2.68, -14, 1.4, 0.18), cone(0x9fe8cf, cx, 1.35, -14, 1.0, 2.75, 0.014));

  // ── 떠다니는 먼지
  const dustN = 260, dp = new Float32Array(dustN * 3);
  for (let i = 0; i < dustN; i++) { dp[i * 3] = Math.random() * 7 - 3.5; dp[i * 3 + 1] = Math.random() * 2.8 + 0.1; dp[i * 3 + 2] = Math.random() * 6 - 4; }
  const dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(dp, 3)),
    new THREE.PointsMaterial({ color: 0xbfd0c8, size: 0.014, opacity: 0.4, ...add(true) }));
  scene.add(dust);

  // ── 문 2개: 닫힘 0 / 열림 π/2. dir=+1이면 경첩이 왼쪽, -1이면 오른쪽
  const doors = {};
  for (const [side, cx, dir] of [['L', -3, 1], ['R', 3, -1]]) {
    const pivot = new THREE.Group(); pivot.position.set(cx - dir * 0.4, 0, -4);
    const dm = new Merger();
    dm.add(boxGeo(0.8, 2.2, 0.05, 0), doorM, M(dir * 0.4, 1.1, 0));
    for (const zs of [1, -1]) {
      for (const [py, ph] of [[1.645, 0.82], [0.6, 0.945]]) {   // 판넬 테두리 몰딩 (텍스처의 판넬 자리 둘레를 입체로)
        const pw = 0.61, z = zs * 0.031;
        dm.add(boxGeo(pw + 0.03, 0.03, 0.012, 0), doorM, M(dir * 0.4, py + ph / 2, z)); dm.add(boxGeo(pw + 0.03, 0.03, 0.012, 0), doorM, M(dir * 0.4, py - ph / 2, z));
        dm.add(boxGeo(0.03, ph, 0.012, 0), doorM, M(dir * 0.4 - pw / 2, py, z)); dm.add(boxGeo(0.03, ph, 0.012, 0), doorM, M(dir * 0.4 + pw / 2, py, z));
      }
      dm.add(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 8), brassM, M(dir * 0.72, 1.02, zs * 0.031, Math.PI / 2));   // 손잡이 받침
      dm.add(boxGeo(0.018, 0.018, 0.05, 0), brassM, M(dir * 0.72, 1.02, zs * 0.05));                                    // 레버 목
      dm.add(boxGeo(0.12, 0.02, 0.02, 0), brassM, M(dir * 0.67, 1.02, zs * 0.07));                                      // 레버 (문 가운데 쪽으로)
      dm.add(boxGeo(0.03, 0.06, 0.006, 0), brassM, M(dir * 0.72, 0.9, zs * 0.028));                                     // 열쇠 구멍 판
    }
    for (const hy of [0.3, 1.1, 1.9]) dm.add(new THREE.CylinderGeometry(0.011, 0.011, 0.1, 4, 1, true), brassM, M(dir * 0.005, hy, 0.03)); // 경첩
    dm.build(pivot); pivot.traverse((c) => { c.userData.tag = 'door' + side; }); // 문 클릭 = 문구멍으로 복도 보기
    scene.add(pivot);
    doors[side] = { pivot, dir, angle: 0, target: 0, shake: 0 };
  }

  // ── 클릭 대상: 옛날 브라운관 TV 두 대(큰 것 = 거래 모니터, 작은 것 = CCTV 모니터). 앞 케이스·화면은 클릭 판정 때문에 합치지 않고,
  //    뒤쪽 배불뚝이 통은 합친다. 화면은 가운데가 살짝 볼록한 곡면.
  const tvBack = new Merger();
  const crtBack = (w, h, x, y, z, len) => { // 사각뿔대 뒤통: 앞(w×h)에서 뒤로 갈수록 62%로 좁아진다
    const g = new THREE.CylinderGeometry(0.62 * Math.SQRT1_2, Math.SQRT1_2, len, 4, 1); g.rotateY(Math.PI / 4); g.rotateX(-Math.PI / 2);
    tvBack.add(g, crtM, M(x, y, z - len / 2, 0, 0, 0, w, h, 1));
  };
  const bulge = (w, h, b) => { // 볼록한 브라운관 유리
    const g = new THREE.PlaneGeometry(w, h, 8, 6), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const u = (2 * p.getX(k)) / w, v = (2 * p.getY(k)) / h; p.setZ(k, b * (1 - u * u * 0.85) * (1 - v * v * 0.85)); }
    g.computeVertexNormals(); return g;
  };
  const monitor = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.9, 0.22, 2, 0.05), crtM);
  monitor.position.set(-0.7, 1.24, -3.56); monitor.userData.tag = 'monitor'; scene.add(monitor);
  const pickM = new THREE.MeshBasicMaterial({ visible: false });   // 클릭 판정용(그리지 않음): 케이스 모양은 tvBack에 합쳐 그린다
  tvBack.add(monitor.geometry, crtM, M(-0.7, 1.24, -3.56)); monitor.material = pickM;
  crtBack(1.1, 0.82, -0.7, 1.23, -3.67, 0.3);
  const screenCv = document.createElement('canvas'); screenCv.width = 512; screenCv.height = 360;
  const screenTex = new THREE.CanvasTexture(screenCv); screenTex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(bulge(1.0, 0.7, 0.035), new THREE.MeshBasicMaterial({ map: screenTex }));
  screen.position.set(-0.7, 1.25, -3.448); screen.userData.tag = 'monitor'; scene.add(screen);
  const screenGlow = glow(0x00e676, -0.7, 1.25, -3.3, 1.9, 0.12);
  const camMon = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.5, 0.2, 2, 0.04), crtM);
  camMon.position.set(-1.62, 1.03, -3.47); camMon.userData.tag = 'cctv'; scene.add(camMon);
  tvBack.add(camMon.geometry, crtM, M(-1.62, 1.03, -3.47)); camMon.material = pickM;
  crtBack(0.56, 0.46, -1.62, 1.025, -3.57, 0.28);
  const tvMeshes = tvBack.build(scene);
  // 작은 CRT: 복도 CCTV 실시간 화면. 복도 카메라를 작은 렌더 타깃(160×120)에 가끔(초당 약 10회) 찍어 녹색 야간 영상으로 보여 준다. 좌·우 카메라 교대.
  const camRT = new THREE.WebGLRenderTarget(160, 120);
  const feedCam = new THREE.PerspectiveCamera(70, 4 / 3, 0.1, 60);
  const camScreen = new THREE.Mesh(bulge(0.48, 0.36, 0.02), new THREE.ShaderMaterial({
    uniforms: { tFeed: { value: camRT.texture }, time: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tFeed; uniform float time; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 c = vUv * 2.0 - 1.0; float r2 = dot(c, c);
        vec2 uv = c * (1.0 + 0.08 * r2) * 0.5 + 0.5;
        float n = hash(floor(vUv * vec2(160.0, 120.0)) + floor(time * 24.0));
        float l = dot(texture2D(tFeed, uv).rgb, vec3(0.299, 0.587, 0.114));
        l = pow(max(l, 0.0), 0.8) * 1.5 + (n - 0.5) * 0.12;
        l *= 0.8 + 0.2 * step(0.5, fract(vUv.y * 60.0));
        vec3 col = vec3(l * 0.72, l, l * 0.8) * smoothstep(1.7, 0.5, r2);
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) col = vec3(0.0);
        gl_FragColor = vec4(col, 1.0);
      }`,
  }));
  camScreen.position.set(-1.62, 1.04, -3.368); camScreen.userData.tag = 'cctv'; scene.add(camScreen);
  const camCv = document.createElement('canvas'); camCv.width = 128; camCv.height = 16;   // 화면 위 'CAM 1 ● REC' 글자
  const camTex = new THREE.CanvasTexture(camCv); camTex.colorSpace = THREE.SRGBColorSpace;
  const camLabel = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.05), new THREE.MeshBasicMaterial({ map: camTex, transparent: true, depthWrite: false }));
  camLabel.position.set(-1.62, 1.18, -3.345); scene.add(camLabel);
  let feedSide = 'L', feedSwapT = 0, feedT = 0;
  const drawCamLabel = () => {
    const g = camCv.getContext('2d'); g.clearRect(0, 0, 128, 16);
    g.font = 'bold 11px monospace'; g.fillStyle = 'rgba(170,255,200,0.9)'; g.fillText(feedSide === 'L' ? 'CAM 1 좌측' : 'CAM 2 우측', 2, 12);
    g.fillStyle = '#ff4040'; g.beginPath(); g.arc(104, 7, 3, 0, 7); g.fill(); g.fillStyle = 'rgba(255,120,120,0.9)'; g.fillText('REC', 109, 12);
    camTex.needsUpdate = true;
  };
  drawCamLabel();
  const locker = new THREE.Mesh(new RoundedBoxGeometry(0.8, 2, 0.55, 1, 0.02), metalM);
  locker.position.set(LOCKER_X, 1, -3.72); locker.userData.tag = 'locker'; scene.add(locker);
  // 사물함 철문 (은신 실패 장면 전용): 경첩은 왼쪽 모서리. 평소에는 숨겨 두고(틈은 CSS로 표현) 벌컥 열릴 때만 보인다.
  // 사물함 앞면 장식(문 틈은 몸체에 남고, 나머지는 문에 붙어 있으므로 철문이 벌컥 열릴 때 함께 숨긴다)
  const lockerFront = new THREE.Group(); scene.add(lockerFront);
  {
    const fz = -3.443, L = LOCKER_X, lf = new Merger(), lfM = metalM.clone(); lfM.vertexColors = true;   // 앞면 장식은 재질 하나(정점 색)로 묶는다
    const T_METAL = 0xffffff, T_BRASS = 0xc9a04a, T_PAPER = 0xe8dfc4, T_PLASTIC = 0x202020;
    const fb = (w, h, d, x, y, z, c, rx = 0) => lf.add(tint(boxGeo(w, h, d, 0), c), lfM, M(x, y, z, rx));
    for (const [x, y, w, h] of [[L - 0.375, 1, 0.006, 1.94], [L + 0.375, 1, 0.006, 1.94], [L, 1.97, 0.76, 0.006], [L, 0.03, 0.76, 0.006]]) box(w, h, 0.004, x, y, fz, plasticM, 0); // 문 틈
    for (let i = 0; i < 6; i++) { fb(0.4, 0.012, 0.03, L, 1.9 - i * 0.025, fz + 0.006, T_METAL, 0.6); fb(0.4, 0.012, 0.03, L, 0.36 - i * 0.025, fz + 0.006, T_METAL, 0.6); } // 위·아래 환기구
    fb(0.03, 0.15, 0.03, L + 0.29, 1.02, fz + 0.012, T_METAL);                             // 손잡이
    fb(0.05, 0.07, 0.008, L + 0.29, 1.15, fz + 0.004, T_BRASS);                            // 자물쇠 고리판
    fb(0.08, 0.035, 0.004, L, 1.95, fz + 0.003, T_PAPER);                                   // 번호표
    for (const hy of [0.3, 1.0, 1.7]) st.add(new THREE.CylinderGeometry(0.01, 0.01, 0.08, 6), metalM, M(L - 0.395, hy, fz));
    for (let i = 0; i < 6; i++) fb(0.4, 0.014, 0.012, L, 1.82 - i * 0.04, -3.44, T_PLASTIC);
    fb(0.035, 0.16, 0.035, L - 0.25, 1.0, -3.43, T_BRASS);
    lf.build(lockerFront);
  }
  const lockerDoor = new THREE.Group(); lockerDoor.position.set(LOCKER_X - 0.39, 1, -3.44); lockerDoor.visible = false; scene.add(lockerDoor);
  { const dm = new Merger(); dm.add(boxGeo(0.78, 1.96, 0.025, 0), metalM, M(0.39, 0, 0));
    for (let i = 0; i < 6; i++) dm.add(boxGeo(0.4, 0.014, 0.03, 0), plasticM, M(0.39, 0.82 - i * 0.04, 0));
    dm.add(boxGeo(0.035, 0.16, 0.05, 0), brassM, M(0.64, 0, -0.02)); dm.build(lockerDoor); }
  let lockerAngle = 0;
  // 사물함 안쪽(은신 화면 전용): 철문 안쪽 면에 뚫린 환기구와 기울어진 날개(루버). 눈은 날개 사이 틈으로만 밖을 본다.
  // 안쪽 면은 조명을 등져 어둡고, 날개 윗면·구멍 테두리만 형광등 빛을 받아 희미하게 빛난다. 숨어 있을 때만 보인다.
  const lockerIn = new THREE.Group(); lockerIn.visible = false; scene.add(lockerIn);
  {
    const innerM = std({ map: T.metal.map, bumpMap: T.metal.bump, bumpScale: 1.4, color: 0x6a6f70, roughness: 0.62, metalness: 0.4 });
    const li = new Merger(), L = LOCKER_X, z = -3.455, VW = 0.064, VB = 1.452, VT = 1.548, LB = 0.16, LT = 0.32, LW = 0.105; // 구멍: 가로 ±VW, 세로 VB~VT (카메라 높이 1.5 가운데)
    const plate = (x0, x1, y0, y1) => li.add(boxGeo(x1 - x0, y1 - y0, 0.003, 0), innerM, M((x0 + x1) / 2, (y0 + y1) / 2, z));
    plate(L - 0.38, L - LW, 0.04, 1.96); plate(L + LW, L + 0.38, 0.04, 1.96); for (const [a, b] of [[L - LW, L - VW], [L + VW, L + LW]]) { plate(a, b, LT, 1.96); plate(a, b, 0.04, LB); } plate(L - VW, L + VW, VT, 1.96); plate(L - VW, L + VW, LT, VB); plate(L - VW, L + VW, 0.04, LB);
    for (const [x, y, w, h] of [[L, LT + 0.004, LW * 2 + 0.016, 0.008], [L, LB - 0.004, LW * 2 + 0.016, 0.008], [L - LW - 0.004, (LB + LT) / 2, 0.008, LT - LB], [L + LW + 0.004, (LB + LT) / 2, 0.008, LT - LB]]) li.add(boxGeo(w, h, 0.012, 0), innerM, M(x, y, z - 0.006));   // 아래 환기구: 숙였을 때(Ctrl) 발치를 본다
    for (let i = 0; i < 3; i++) li.add(boxGeo(LW * 2, 0.005, 0.007, 0), innerM, M(L, LB + 0.022 + i * 0.056, z + 0.002, 0.25));
    for (const [x, y, w, h] of [[L, VT + 0.004, VW * 2 + 0.016, 0.008], [L, VB - 0.004, VW * 2 + 0.016, 0.008], [L - VW - 0.004, 1.5, 0.008, VT - VB], [L + VW + 0.004, 1.5, 0.008, VT - VB]])
      li.add(boxGeo(w, h, 0.012, 0), innerM, M(x, y, z - 0.006));                            // 구멍 둘레 접힌 테두리
    for (let i = 0; i < 7; i++) li.add(boxGeo(VW * 2, 0.006, 0.007, 0), innerM, M(L, VB + 0.008 + i * 0.0135, z + 0.002, 0.25)); // 바깥쪽이 아래로 기운 날개
    for (const [x, y] of [[-0.1, 0.075], [0.1, 0.075], [-0.1, -0.075], [0.1, -0.075]]) li.add(new THREE.CylinderGeometry(0.005, 0.006, 0.004, 8), innerM, M(L + x, 1.5 + y, z - 0.003, Math.PI / 2)); // 리벳
    li.add(boxGeo(0.03, 0.5, 0.018, 0), innerM, M(L - 0.17, 1.45, z - 0.01));               // 세로 보강대
    li.build(lockerIn);
  }

  // ── 전임자의 흔적(달력·사원증·벽의 금)과 괴물이 뒤지고 간 자국(발자국·흩어진 서류·열린 서랍·긁힌 사물함)
  // 그림은 모두 캔버스 한 장(atlas)에 그리고 메시 하나로 합친다: Draw Call 1. 바뀔 때만 다시 만든다.
  const atCv = document.createElement('canvas'); atCv.width = atCv.height = 1024;
  const atTex = new THREE.CanvasTexture(atCv); atTex.colorSpace = THREE.SRGBColorSpace; atTex.anisotropy = 4;
  const decorM = std({ map: atTex, transparent: true, alphaTest: 0.03, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const AT = { cal: [0, 0, 384, 512], badge: [384, 0, 256, 352], tally: [640, 0, 384, 352], foot: [0, 512, 128, 256], footR: [128, 512, -128, 256], paper: [128, 512, 182, 256], metal: [320, 512, 60, 60], dark: [384, 512, 60, 60], claw: [448, 512, 256, 384], shade: [704, 512, 256, 256] }; // [x, y, 폭, 높이]
  const scratchLine = (g, x0, y0, x1, y1, w, col) => { // 손톱으로 긁은 선: 가늘게 여러 번, 끝이 흐려진다
    for (let k = 0; k < 3; k++) { g.strokeStyle = col; g.globalAlpha = 0.35 + Math.random() * 0.5; g.lineWidth = w * (0.4 + Math.random() * 0.7); g.beginPath(); g.moveTo(x0 + (Math.random() - 0.5) * w * 1.6, y0 + (Math.random() - 0.5) * 8); g.quadraticCurveTo((x0 + x1) / 2 + (Math.random() - 0.5) * 5, (y0 + y1) / 2, x1 + (Math.random() - 0.5) * w * 1.6, y1 + (Math.random() - 0.5) * 12); g.stroke(); }
    g.globalAlpha = 1;
  };
  function drawAtlas(night) {
    const g = atCv.getContext('2d'); g.clearRect(0, 0, 1024, 1024); g.lineCap = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle';
    // 달력: 지나간 밤은 붉은 가위표, 오늘은 동그라미, 6일부터는 까맣게 칠해져 있다
    g.fillStyle = '#b9b097'; g.fillRect(8, 8, 368, 496); g.fillStyle = '#5a1512'; g.fillRect(8, 8, 368, 92);
    g.fillStyle = '#d8cfb6'; g.font = 'bold 50px Georgia, serif'; g.fillText('야간 근무', 192, 56);
    for (let d = 1; d <= 30; d++) {
      const c = (d - 1) % 5, r = Math.floor((d - 1) / 5), x = 14 + c * 72, y = 108 + r * 65;
      if (d > 5) { g.fillStyle = '#0d0b0a'; g.fillRect(x - 3 + Math.random() * 4, y - 3 + Math.random() * 4, 73, 66); continue; }
      g.strokeStyle = '#6b624e'; g.lineWidth = 2; g.strokeRect(x, y, 68, 60); g.fillStyle = '#211c15'; g.font = 'bold 34px Georgia, serif'; g.fillText(d, x + 34, y + 32);
      if (d < night) { scratchLine(g, x + 6, y + 5, x + 62, y + 56, 8, '#8f1410'); scratchLine(g, x + 62, y + 5, x + 6, y + 56, 8, '#8f1410'); }
      if (d === night) { g.strokeStyle = '#a3130d'; g.lineWidth = 7; g.beginPath(); g.ellipse(x + 34, y + 31, 35, 31, 0.15, 0.3, 6.9); g.stroke(); }
    }
    // 사원증: 얼굴이 긁혀 나갔다
    g.fillStyle = '#c4bda9'; g.fillRect(392, 8, 240, 336); g.fillStyle = '#1f3a3a'; g.fillRect(392, 8, 240, 52); g.fillStyle = '#d5dcd2'; g.font = 'bold 28px sans-serif'; g.fillText('BLACK MARKET', 512, 35, 220);
    g.fillStyle = '#6f746c'; g.fillRect(432, 76, 160, 180); g.fillStyle = '#23211f'; g.beginPath(); g.ellipse(512, 262, 72, 54, 0, Math.PI, 0); g.fill(); g.fillStyle = '#a58f79'; g.beginPath(); g.ellipse(512, 156, 42, 54, 0, 0, 7); g.fill();
    for (let i = 0; i < 26; i++) { const a = -0.6 + Math.random() * 0.5, r = 36 + Math.random() * 34, x = 512 + (Math.random() - 0.5) * 26, y = 156 + (Math.random() - 0.5) * 62; scratchLine(g, x - Math.cos(a) * r, y - Math.sin(a) * r, x + Math.cos(a) * r, y + Math.sin(a) * r, 6, i % 4 ? '#e2dccb' : '#17120f'); }
    g.fillStyle = '#1c1a17'; g.font = 'bold 40px monospace'; g.fillText(night >= 5 ? 'No. 48' : 'No. 47', 512, 306);
    // 벽의 금: 다섯 개씩 묶어 마흔일곱
    for (let i = 0; i < 47; i++) {
      const b = Math.floor(i / 5), k = i % 5, x = 662 + (b % 4) * 88, y = 22 + Math.floor(b / 4) * 112;
      if (k < 4) scratchLine(g, x + k * 15, y, x + k * 15 + 3, y + 78, 5, '#d8cbb0'); else scratchLine(g, x - 9, y + 66, x + 58, y + 14, 5, '#d8cbb0');
    }
    // 발자국(왼발. 오른발은 UV를 뒤집어 쓴다): monster.js의 발 뼈대(FOOT_RAYS)를 그대로 바닥에 눕혀 그린다. 위가 발끝
    { const S = 128 / FOOT[0], P = ([x, , z]) => [64 - x * S, 640 - (z - FOOT_MID) * S];
      const press = (a, b, k) => { const [x0, y0] = P(a), [x1, y1] = P(b), r0 = a[3] * S * k, r1 = Math.max(0.6, b[3] * S * k), n = 14; for (let i = 0; i <= n; i++) { const t = i / n; g.beginPath(); g.arc(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r0 + (r1 - r0) * t, 0, 7); g.fill(); } };
      g.fillStyle = '#8a8474';
      for (const ray of FOOT_RAYS) for (let j = 1; j < ray.length; j++) { g.globalAlpha = 0.09; press(ray[j - 1], ray[j], 1.2); g.globalAlpha = 0.3; press(ray[j - 1], ray[j], 0.8); }
      g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 0.68; g.fillRect(0, 512, 128, 256); g.globalCompositeOperation = 'source-over';   // 발등이 떠 있던 곳은 흐리게
      for (const ray of FOOT_RAYS) { g.globalAlpha = 0.09; press(ray[ray.length - 2], ray[ray.length - 1], 0.9); }   // 발톱이 찍힌 끝은 진하다
      for (const ray of FOOT_RAYS) for (const p of ray.slice(1, -1)) if (p[3] > 0.018) { const [x, y] = P(p); for (let i = 0; i < 5; i++) { g.globalAlpha = 0.1; g.beginPath(); g.arc(x, y, p[3] * S * (1.2 - i * 0.12), 0, 7); g.fill(); } }   // 체중이 실린 마디
      g.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 70; i++) { const x = Math.random() * 128, y = 525 + Math.random() * 230, w = 3 + Math.random() * 10, b = g.createRadialGradient(x, y, 0, x, y, w); b.addColorStop(0, 'rgba(0,0,0,0.5)'); b.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = 1; g.fillStyle = b; g.fillRect(x - w, y - w, w * 2, w * 2); }   // 재가 덜 묻은 얼룩
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; }
    for (let i = 0; i < 90; i++) { g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 0.5; g.fillRect(Math.random() * 128, 520 + Math.random() * 240, 2 + Math.random() * 8, 1.5); } g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    // 서류
    g.fillStyle = '#b3ac98'; g.fillRect(130, 514, 178, 252); g.fillStyle = '#6a6456'; for (let i = 0; i < 13; i++) g.fillRect(146, 556 + i * 14, 60 + ((i * 37) % 86), 4); g.fillStyle = '#7c1512'; g.font = 'bold 26px sans-serif'; g.fillText('편입', 262, 740);
    g.fillStyle = '#4b5052'; g.fillRect(318, 510, 64, 64); g.fillStyle = '#0a0b0b'; g.fillRect(382, 510, 64, 64);
    // 사물함 철문을 긁어내린 자국 네 줄
    for (let i = 0; i < 4; i++) { scratchLine(g, 480 + i * 52, 540 + i * 10, 496 + i * 48, 850 - i * 26, 11, '#c9cdc8'); scratchLine(g, 484 + i * 52, 545 + i * 10, 499 + i * 48, 842 - i * 26, 5, '#0b0b0b'); }
    const sh = g.createRadialGradient(832, 640, 4, 832, 640, 124); sh.addColorStop(0, 'rgba(0,0,0,0.75)'); sh.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = sh; g.fillRect(704, 512, 256, 256);
    atTex.needsUpdate = true;
  }
  const toAtlas = (geo, k) => { const [x, y, w, h] = AT[k], uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * w) / 1024, 1 - (y + (1 - uv.getY(i)) * h) / 1024); return geo; };
  const flat = (k, w, h, x, y, z, rx = 0, ry = 0, rz = 0) => toAtlas(new THREE.PlaneGeometry(w, h), k).applyMatrix4(M(x, y, z, rx, ry, rz));
  const solid = (k, w, h, d, x, y, z) => toAtlas(boxGeo(w, h, d, 0), k).applyMatrix4(M(x, y, z));
  const onFloor = (k, w, h, x, z, a, i = 0) => flat(k, w, h, x, 0.006 + i * 0.0004, z, -Math.PI / 2, 0, a);
  const NOTE_AT = { cal: [0.36, 1.78, 0.42, 0.56], badge: [-1.98, 1.86, 0.3, 0.41], tally: [2.02, 1.93, 0.66, 0.6] };   // 벽에 붙은 것: [x, y, 폭, 높이]
  const notePick = Object.entries(NOTE_AT).map(([k, [x, y, w, h]]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ visible: false })); m.position.set(x, y, -3.96); m.userData.tag = 'note-' + k; scene.add(m); return m; });
  const decorMesh = new THREE.Mesh(new THREE.BufferGeometry(), decorM); scene.add(decorMesh);
  // 의자 자리: 처음 → 사물함 쪽으로 돌아앉음 → 사물함 바로 앞에서 마주 봄 [x, z, 회전]
  const CHAIR_AT = [[chX, chZ, 0], [0.42, -2.25, -0.6], [1.16, -2.5, 0.06]];
  const PAPERS = [[0.9, -2.2, 0.4], [-0.5, -2.1, 1.9], [1.7, -1.8, 2.6], [0.2, -1.5, 0.9], [-1.4, -1.7, 2.2], [1.2, -1.2, 1.3], [-0.9, -0.9, 0.2], [2.4, -1.9, 1.7], [0.6, -0.8, 2.9]];
  let messKey = null;
  // mess: 그 밤에 들어와 뒤지고 나간 문을 차례로 적은 글자열('LRL'). 많을수록 사무실이 어질러진다
  function setMess(mess = '') {
    if (mess === messKey) return; messKey = mess;
    const n = mess.length, parts = [], [x, z, a] = CHAIR_AT[Math.min(n, CHAIR_AT.length - 1)];
    chair.position.set(x, 0, z); chair.rotation.y = a;
    parts.push(onFloor('shade', 0.9, 0.9, x, z, 0));
    for (const [k, [nx, ny, w, h]] of Object.entries(NOTE_AT)) parts.push(flat(k, w, h, nx, ny, -3.985, 0, 0, k === 'cal' ? 0.02 : k === 'badge' ? -0.05 : 0));
    for (const side of new Set(mess)) { // 문에서 사물함 앞까지 걸어온 발자국, 그리고 사물함 앞에 나란히 멈춰 선 두 발
      const x0 = DOOR_X[side] * 0.96, z0 = -3.55, x1 = LOCKER_X + Math.sign(DOOR_X[side]) * 0.45, z1 = -2.45, len = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / len, dz = (z1 - z0) / len, N = Math.floor(len / 0.34);
      for (let i = 0; i <= N; i++) { const s = i % 2 ? 1 : -1, k = i / N; parts.push(onFloor(s > 0 ? 'footR' : 'foot', ...FOOT, x0 + (x1 - x0) * k - dz * 0.13 * s, z0 + (z1 - z0) * k + dx * 0.13 * s, Math.atan2(-dx, -dz), 1)); }
    }
    if (n) for (const s of [-1, 1]) parts.push(onFloor(s > 0 ? 'footR' : 'foot', ...FOOT, LOCKER_X + s * 0.13, -2.84 - FOOT_MID, 0, 2));
    PAPERS.slice(0, n * 3).forEach(([px, pz, r], i) => parts.push(onFloor('paper', 0.21, 0.297, px, pz, r, 3 + i)));
    if (n >= 2) { // 캐비닛 맨 위 서랍이 열려 있다
      const y = 1.08, zf = -3.36, D = 0.3;
      parts.push(solid('metal', 0.45, 0.39, 0.018, 2.05, y, zf + D), solid('metal', 0.012, 0.3, D, 1.84, y - 0.03, zf + D / 2), solid('metal', 0.012, 0.3, D, 2.26, y - 0.03, zf + D / 2), solid('dark', 0.41, 0.02, D, 2.05, y - 0.1, zf + D / 2));
      parts.push(flat('paper', 0.21, 0.297, 1.98, y + 0.12, zf + D * 0.55, -0.35, 0.2, 0.15), flat('paper', 0.21, 0.297, 2.13, y + 0.1, zf + D * 0.35, -0.2, -0.1, -0.2));
    }
    if (n >= 3) parts.push(flat('claw', 0.42, 0.63, LOCKER_X - 0.12, 0.9, -3.436, 0, 0, 0.06)); // 사물함 철문의 긁힌 자국(눈높이 틈은 비워 둔다)
    decorMesh.geometry.dispose(); decorMesh.geometry = mergeGeometries(parts);
  }
  // 사물함 안쪽에 손톱으로 새긴 글씨와 밤을 센 금 (은신 화면에서만 보인다)
  const inCv = document.createElement('canvas'); inCv.width = 512; inCv.height = 128;
  const inTex = new THREE.CanvasTexture(inCv); inTex.colorSpace = THREE.SRGBColorSpace;
  const inMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.128, 0.032), new THREE.MeshBasicMaterial({ map: inTex, color: 0x77807a, ...add(false) }));
  inMesh.position.set(LOCKER_X, 1.5715, -3.4585); inMesh.rotation.y = Math.PI; lockerIn.add(inMesh);
  function setTraces(night = 1) {
    drawAtlas(night);
    const g = inCv.getContext('2d'); g.clearRect(0, 0, 512, 128); g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineCap = 'round';
    g.font = "400 60px 'Malgun Gothic', sans-serif"; const s = TRACES.scratch[night - 1] || '', w = g.measureText(s).width, bar = night * 17 + 22, x0 = (512 - w - bar) / 2;
    for (let i = 0; i < Math.min(night, 4); i++) scratchLine(g, x0 + i * 17, 34, x0 + i * 17 + 3, 98, 6, '#fff');
    if (night > 4) scratchLine(g, x0 - 9, 88, x0 + 40, 58, 6, '#fff');   // 다섯 번째 금은 긋다가 끊겼다
    [...s].reduce((x, ch) => { g.save(); g.translate(x, 66 + (Math.random() - 0.5) * 9); g.rotate((Math.random() - 0.5) * 0.16); g.strokeStyle = '#fff'; g.lineJoin = 'round';
      for (let k = 0; k < 4; k++) { g.globalAlpha = 0.3 + Math.random() * 0.35; g.lineWidth = 0.8 + Math.random() * 1.6; g.save(); g.rotate((Math.random() - 0.5) * 0.09); g.scale(1, 0.94 + Math.random() * 0.14); g.strokeText(ch, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5); g.restore(); }   // 같은 획을 여러 번 덧긁은 자국
      g.restore(); return x + g.measureText(ch).width; }, x0 + bar);
    g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 150; i++) { g.globalAlpha = 0.75; g.fillRect(Math.random() * 512, Math.random() * 128, 4 + Math.random() * 22, 1.6); } g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;  // 긁힌 결
    inTex.needsUpdate = true;
  }
  setTraces(1); setMess('');

  // ── 조명 (그림자 없음): 하늘/바닥 반사광 + 형광등 1 + 복도/문 앞 1
  const ambient = new THREE.HemisphereLight(0x6d8490, 0x0c0907, 0.2); scene.add(ambient);
  const lamp = new THREE.PointLight(0xd6efe4, 17, 12, 1.6); lamp.position.set(0, 2.75, -1); scene.add(lamp);
  const monLight = new THREE.PointLight(0x00e676, 0.9, 3.2, 2); monLight.position.set(-0.7, 1.3, -3.05); scene.add(monLight); // 모니터 빛이 책상·의자를 아래서 비춘다
  const corridorLamp = new THREE.PointLight(0xff3020, 0, 16, 1.4); corridorLamp.position.set(3, 2.2, -8); scene.add(corridorLamp);

  // ── 퉁퉁퉁사후르
  const { group: monster, head, setIR, setArms } = createMonster(T);
  monster.visible = false; scene.add(monster);
  // Draw Call 줄이기: 가려서 안 보이는 물체는 아예 그리지 않는다
  //  · 복도 전용(콘크리트·타일·복도 형광관·복도 빛 번짐): 사무실에서 두 문이 닫혀 있으면 벽에 가려 안 보인다
  //  · 사무실 전용(TV·시계·사물함·형광등 빛·먼지·비상구 표지): CCTV·문구멍·작은 TV 화면(복도)에서는 안 보인다
  const hallOnly = [...staticMeshes.filter((m) => m.material === concM || m.material === tileM || m.material === corrTubeM), ...hallFx.L, ...hallFx.R];
  const roomOnly = [clockFace, clockGlass, lampGlow, lampCone, ...tvMeshes, screen, screenGlow, camScreen, camLabel, locker, lockerFront, dust, chair, decorMesh, ...exitMeshes];
  const hideWhile = (objs, fn) => { const v = objs.map((o) => o.visible); for (const o of objs) o.visible = false; fn(); objs.forEach((o, i) => { o.visible = v[i]; }); };

  // ── 상태
  let titleView = false, stage = 0, hiding = false, jumping = false, jumpT = 0, t = 0;
  let fakeSide = null, peep = null, peepDark = false, cctv = null, monSide = null, monPos = 0, monPhase = 'wait', burstT0 = 0, huntT0 = 0, jumpLocker = false, gaze = null, insideU = 0, crouch = false, crouchK = 0; // gaze: 사물함 틈을 들여다보는 구간 { at, end }(들어온 뒤 초) · insideU: 들어온 뒤 지난 게임 시간 · crouchK: 0 서 있음 ~ 1 숙임 // cctv: null | 'L' | 'R'
  let yaw = 0, pitch = 0, tyaw = 0, tpitch = 0;
  let fpsCap = 60, lastRender = 0;
  const monsterPos = new THREE.Vector3();

  // CCTV에 비치는 문 앞 괴물: 카메라를 올려다본다. 문고리가 돌 때도 자세가 같아 숨을 순간은 알려 주지 않는다
  const cctvPose = (pos) => { if (monPos > 0 && (monPhase === 'wait' || monPhase === 'rattle')) { pos.z = CCTV_Z[monPos]; head.rotation.x = monPos >= 3 ? -0.3 : 0; } };
  const headY = head.position.y; let gazing = false;
  function placeMonster() {
    let show = false; gazing = false;
    const sx = DOOR_X[monSide] || 0;
    head.rotation.x = 0; head.rotation.y = 0; head.position.y = headY; let gazeK = 0; // 걷거나 고개를 돌릴 때만 아래에서 다시 정한다
    let swing = 0.07, swingPh = t * 1.3;   // 팔 흔들기: 서 있을 때는 축 늘어져 미세하게 흔들린다(진폭 rad, 위상)
    if (jumping) show = true;
    else if (hiding) { // 사물함 안: 문 앞까지 온 괴물이 사무실로 들어와 사물함 바로 앞까지 다가온다 (환기구 틈 너머로만 보인다)
      show = monPos >= 3 && (monPhase === 'inside' || monPhase === 'hunt' || monPhase === 'locker');
      if (monPhase === 'hunt' || monPhase === 'locker') { // 들켰다: 문에서 사물함 앞까지 곧장 걸어와 멈춘다
        if (!huntT0) huntT0 = t;
        const k = Math.min(1, (t - huntT0) / 1.8), e = k * (2 - k);
        monsterPos.set(THREE.MathUtils.lerp(sx * 0.8, LOCKER_X, e), 0, THREE.MathUtils.lerp(-3.2, -2.75, e));
        if (k < 1) { swing = 0.5 * (1 - k * k); swingPh = (t - huntT0) * 7; }
        monster.rotation.y = Math.PI + (1 - e) * Math.sign(sx) * 0.6;
      } else if (show) {
        // 못 찾은 채 지나간다: 문으로 들어와(시야 밖) → 사물함 앞을 가로질러 걸어가며 한 번 고개를 이쪽으로 돌린다 → 반대편으로 빠져 시야 밖에서 뒤진다
        // 들어와 있는 시간은 짧다(1단계 약 2초 = 은신 6.5초 - 신호 4.5초). 그래서 0.5초 만에 들어와 1.6초 동안 틈 앞을 지나간다.
        const u = insideU, side = Math.sign(sx) || 1, dir = -side;       // dir: 걸어가는 방향(문 반대쪽)
        const ax = LOCKER_X + side * 1.05, bx = LOCKER_X - side * 1.15, z = -2.3, IN = 0.5, PASS = 1.6;
        let walk = 0;
        huntT0 = gaze && u > 1 ? t - 10 : 0;   // 눈이 마주치면 그 자리에서 문을 연다(문에서부터 다시 걸어오지 않게)
        if (gaze && u >= IN) { // 들여다보기: 사물함 앞까지 와서 몸을 돌리고 → 허리를 숙여 틈에 눈을 댄 채 멈춘다 → 다시 일어나 반대편으로 간다
          const sm = (v) => { v = Math.min(1, Math.max(0, v)); return v * v * (3 - 2 * v); };
          const len = gaze.end - gaze.at, p = (u - gaze.at) / len, come = sm((u - IN) / 0.7), turn = sm((u - 0.9) / 0.4), lean = sm((u - gaze.at + 0.45) / 0.45), up = sm((u - gaze.end) / 0.3), off = sm((u - gaze.end - 0.2) / 0.9), k = lean * (1 - up);
          const back = len > 2.8 && p > 0.4 && p < 0.8 ? Math.sin((p - 0.4) / 0.4 * Math.PI) * 0.16 : 0;   // 오래 볼 때는 반 걸음 물러났다가 다시 붙는다(발은 계속 보인다): 가는 척
          monsterPos.set(off > 0 ? THREE.MathUtils.lerp(LOCKER_X, bx, off) : THREE.MathUtils.lerp(ax, LOCKER_X, come), 0, THREE.MathUtils.lerp(THREE.MathUtils.lerp(z, -2.6, come), -2.84, k) + back);
          head.position.y = headY - 0.33 * k; gazeK = Math.max(turn * (1 - off), k);   // 윗몸만 내린다: 아래 틈으로 발이 그대로 보이게
          monster.rotation.y = Math.PI / 2 * dir * (1 + turn * (1 - sm((u - gaze.end - 0.05) / 0.4)));
          head.rotation.x = 0.2 * k; swing = 0.03;
          if (come < 1 || off > 0 && off < 1) { monsterPos.y += Math.abs(Math.sin(u * 7.5)) * 0.03; swing = 0.4; swingPh = u * 7.5; }
        }
        else if (u < IN) { const e = u / IN; monsterPos.set(THREE.MathUtils.lerp(sx * 0.8, ax, e), 0, THREE.MathUtils.lerp(-3.2, z, e)); monster.rotation.y = Math.PI / 2 * dir + side * 0.5 * (1 - e); walk = 1; }
        else if (u < IN + PASS) {
          const k = (u - IN) / PASS;
          monsterPos.set(THREE.MathUtils.lerp(ax, bx, k), 0, z + Math.sin(k * Math.PI) * 0.12);
          monster.rotation.y = Math.PI / 2 * dir;
          head.rotation.y = dir * 0.75 * Math.sin(Math.min(1, Math.max(0, (k - 0.25) / 0.5)) * Math.PI); // 틈 앞을 지날 때 이쪽으로 고개를 돌렸다가 되돌린다
          walk = 1;
        } else { // 반대편 구석: 등을 보인 채 서류를 뒤진다(시야 밖)
          monsterPos.set(bx + Math.sin(u * 0.9) * 0.05, 0, z - 0.1);
          monster.rotation.y = Math.PI / 2 * dir + Math.sin(u * 0.7) * 0.2;
        }
        if (walk) { const ph = u * 7.5; monsterPos.y = Math.abs(Math.sin(ph)) * 0.035 - 0.02; head.rotation.x = 0.06 + Math.sin(ph * 2) * 0.015; swing = 0.5; swingPh = ph; } // 걸음마다 들썩이고 팔을 앞뒤로 흔든다
      }
      gazing = !!gaze && show && monPhase === 'inside' && insideU > 1.2 && insideU < gaze.end;
    } else if (monPos > 0) { // 복도: 사무실에서는 벽·문에 가려지고, 문이 열리면 틈으로 보인다. CCTV로는 먼저 보인다.
      show = true; monsterPos.set(sx, 0, MON_Z[monPos]);
      if (monPos >= 3 && monPhase === 'rattle') { if (peep) { monsterPos.y -= 0.45; head.rotation.x = 0.12; } } // 숨을 신호: 문구멍에서는 손잡이를 잡으려 몸을 숙여 얼굴이 렌즈 아래로 내려가고 눈만 치켜뜬다. 사무실 화면의 문틈으로는 괴물이 안 보인다(render의 behindDoor)
      if (monPos >= 3 && monPhase === 'burst') { // 철문을 박차고 사무실 안으로 달려든다
        if (!burstT0) burstT0 = t;
        const k = Math.min(1, (t - burstT0) / 0.75), e = k * k;
        monsterPos.set(sx - Math.sign(sx) * e * 0.9, 0, -4.6 + e * 2.2);
        swing = 0.95; swingPh = (t - burstT0) * 13;   // 달려들며 팔을 크게 휘두른다
      } else burstT0 = 0;
      monster.rotation.y = 0; // 늘 사무실 문 쪽을 보고 온다(CCTV·문구멍 카메라는 모두 문 쪽에 있다)
      if (cctv) cctvPose(monsterPos);
    }
    monster.visible = show;
    if (show && !jumping) {
      monster.position.copy(monsterPos);
      if (!hiding && monPos >= 3) monster.rotation.y = 0;
      monster.rotation.z = Math.sin(t * 1.7) * 0.04;
      head.rotation.z = Math.sin(t * 2.3) * 0.05;
      const sw = Math.sin(swingPh) * swing;
      setArms(-sw + 0.55 * gazeK, sw, -0.95 - sw * 0.3 + 1.5 * gazeK);   // 방망이 든 팔과 빈손이 엇갈려 앞뒤로 흔들린다. 방망이는 손끝에서 늘어져 따라 흔들린다
    }
    // 문 앞에 온 쪽 문은 시간이 지나면 조금씩 열린다
    // 문: 손잡이 덜컥(흔들림·살짝 열림) → 들어옴(열림) / 철문 벌컥(활짝, 빠르게)
    for (const k of ['L', 'R']) {
      const d = doors[k], mine = monSide === k && monPos === 3;
      d.target = !mine ? 0 : monPhase === 'burst' ? 1.95 : monPhase === 'inside' || monPhase === 'hunt' || monPhase === 'locker' ? 1.3 : monPhase === 'rattle' ? 0.14 : 0; // 손잡이가 돌면 문이 한 뼘 벌어져 붉은 복도 빛이 샌다(숨을 신호)
      d.fast = mine && monPhase === 'burst';
      if (mine && monPhase === 'rattle') d.shake = Math.max(d.shake, 0.12);
    }
  }

  // 점프스케어: 달려들며 방망이를 머리 위로 치켜들고(0~0.35초) → 한 번 더 젖혔다가(~0.8초) → 카메라를 향해 내려친다(0.8~0.95초).
  // 빈손은 앞으로 뻗어 붙잡으려 한다. 맞는 순간(0.95초) 시야가 기울며 흔들린다(main.js가 소리·암전).
  // 방망이로 세 번 내려친다: 첫 타는 머리 위에서 길게, 두·세 번째는 다시 치켜들어 빠르게. 세 번째에 쓰러진다
  const JUMP_HITS = [1.15, 1.8, 2.45], RE_UP = 0.25;
  function jumpPose() {
    const j = jumpT, ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
    const inward = jumpLocker ? 1.7 : 1.25;   // 사물함은 얼굴이 더 가까워 더 안쪽으로 모아야 화면 가운데를 지난다
    const down = (e) => { const e2 = e * (0.4 + 0.6 * e); return [-3.4 + 2.0 * e2, 0.62 - inward * e, 0.3 - 0.9 * e]; }; // 머리 위 → 화면 정면 가운데로
    let bat, out, g;
    if (j < 0.35) { const e = ease(j / 0.35); bat = -3.1 * e; out = 0.12 + 0.5 * e; g = 0.3; }
    else if (j < 0.8) { bat = -3.1 - 0.3 * ease((j - 0.35) / 0.45); out = 0.62; g = 0.3; }
    else if (j < JUMP_HITS[0]) [bat, out, g] = down((j - 0.8) / (JUMP_HITS[0] - 0.8));
    else {
      let i = 0; while (i < JUMP_HITS.length - 1 && j >= JUMP_HITS[i + 1]) i++;
      const h = JUMP_HITS[i], next = JUMP_HITS[i + 1], d = j - h;
      if (next === undefined) [bat, out, g] = down(1);                 // 세 번째 뒤: 내려친 채로 멈춘다
      else if (d < RE_UP) { const e = ease(d / RE_UP), [b0, o0, g0] = down(1); bat = b0 + (-3.4 - b0) * e; out = o0 + (0.62 - o0) * e; g = g0 + (0.3 - g0) * e; } // 다시 치켜든다
      else [bat, out, g] = down((d - RE_UP) / (next - h - RE_UP));
    }
    setArms(bat, -1.35 - Math.sin(j * 9) * 0.08, g, out, 0.18);
    head.rotation.x = j < 0.8 ? -0.12 : 0.15;   // 치켜들 때 고개를 젖히고, 내려칠 때 숙인다
  }
  function hitJolt() {   // 맞을 때마다 고개가 꺾이고 조금씩 더 기울며 주저앉는다
    let rz = 0, rx = 0;
    JUMP_HITS.forEach((h, n) => {
      if (jumpT < h) return;
      const d = jumpT - h, k = Math.exp(-d * 6), w = n === JUMP_HITS.length - 1 ? 0.18 : 0.08;
      rz += (n % 2 ? -1 : 1) * 0.06 * k + w * (1 - Math.exp(-d * 30)) + Math.sin(d * 40) * 0.05 * k;
      rx -= 0.07 * (1 - Math.exp(-d * 20));
    });
    if (rz) { camera.rotateZ(rz); camera.rotateX(rx); }
  }
  function updateCamera() {
    if (jumping) jumpPose();
    if (jumping && jumpLocker) { // 사물함 안에서: 열린 철문 너머로 얼굴이 들이닥친다
      const k = Math.min(1, jumpT * 2.6), sc = 1.0 + k * 0.1, z = THREE.MathUtils.lerp(-2.2, -2.55, k); // 치켜든 방망이가 보이도록 1m 남짓 떨어져 선다
      monster.scale.setScalar(sc); monster.position.set(LOCKER_X, -0.2 - k * 0.1, z); monster.rotation.set(0, Math.PI, 0);
      camera.position.copy(CAM_LOCKER); camera.lookAt(LOCKER_X, 1.95 * sc - 0.2, z + 0.4); hitJolt();
      return;
    }
    if (jumping) {
      const k = Math.min(1, jumpT * 2.2), z = THREE.MathUtils.lerp(CAM_HOME.z - 6, CAM_HOME.z - 1.7, k), sc = 1.1 + k * 0.3;
      monster.scale.setScalar(sc); monster.position.set(0, -0.3, z); monster.rotation.set(0, 0, 0);
      camera.position.copy(CAM_HOME); camera.lookAt(0, 1.9 * sc - 0.3 - 0.1, z); hitJolt();
      return;
    }
    if (peep) { // 문구멍: 문 바로 바깥 눈높이에서 복도 끝을 본다(넓은 화각 + 셰이더 어안 렌즈). 살짝 숨 쉬듯 흔들린다
      camera.position.set(DOOR_X[peep] + Math.sin(t * 0.7) * 0.004, 1.6 + Math.sin(t * 1.1) * 0.003, -4.1);
      camera.lookAt(DOOR_X[peep], 1.45, -14);
      return;
    }
    if (cctv) { aimCctv(camera, cctv); return; }
    if (titleView) { // 타이틀: 가운데 모니터 중심, 좌우 문이 함께 보이는 고정 구도
      camera.position.set(-0.4 + Math.sin(t * 0.25) * 0.06, 1.45, 2.4);
      camera.lookAt(-0.7 + yaw * 0.6, 1.22 + pitch * 0.3, -3.65);
      return;
    }
    camera.position.copy(hiding ? CAM_LOCKER : CAM_HOME);
    const d = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    if (hiding) camera.position.y = THREE.MathUtils.lerp(CAM_LOCKER.y, CROUCH_Y, crouchK * crouchK * (3 - 2 * crouchK));   // 숙이면 아래 틈으로 바닥 쪽만 보인다
    if (hiding) { d.set(Math.sin(yaw) * 0.12, Math.sin(t * 1.7) * 0.01 - 0.07 * crouchK, 1).normalize(); camera.position.y += Math.sin(t * 1.7) * 0.002; } // 숨죽인 숨: 아주 미세하게 들썩인다
    camera.lookAt(camera.position.clone().add(d));
  }

  let nightFlick = 1, nightDim = 0;
  function setLights(risk) {
    let k = 0.94 + Math.sin(t * 113) * 0.03 + Math.sin(t * 7.3) * 0.03;           // 낡은 형광등의 미세한 떨림
    if (Math.random() < 0.006 * nightFlick) k = 0.35;                                 // 가끔 순간 꺼짐 (단계가 오를수록 잦다)
    k *= 1 - nightDim;                                                                 // 단계가 오를수록 조금씩 어둡다
    if (stage >= 1) k = Math.random() < 0.04 * stage ? 0.12 : k * (1 - stage * 0.12); // 괴물이 가까울수록 형광등이 깜빡인다
    lamp.intensity = 12.5 * k; tubeM.emissiveIntensity = 2.0 * k;
    lampGlow.material.opacity = 0.17 * k; lampCone.material.opacity = 0.009 * k;
    // 비상등: 배터리 등이라 보통은 꾸준히 켜져 있고, 괴물이 가까우면 가끔 지직거린다
    const e = stage >= 2 && Math.random() < 0.05 * stage ? 0.25 : 0.92 + Math.sin(t * 2.1) * 0.03;
    exitM.color.setScalar(e); washM.opacity = 0.1 * e;
    ambient.intensity = cctv ? 0.35 : 0.24;
    if (cctv) { corridorLamp.color.setHex(0x9fe8cf); corridorLamp.position.set(DOOR_X[cctv], 2.55, CCTV_LAMP_Z); corridorLamp.intensity = CCTV_LAMP; } // IR 조명은 문 위 카메라 앞쪽
    else if (peep) { // 문구멍: 누렇게 바랜 복도 형광등. 괴물이 가까우면 깜빡이고, 신호 끊김(peepDark) 동안은 꺼진다
      corridorLamp.color.setHex(0xd9d2a8); corridorLamp.position.set(DOOR_X[peep], 2.6, -9);
      corridorLamp.intensity = peepDark ? 0.15 : (monPos >= 2 && Math.random() < 0.08 ? 0.6 : 5 + Math.sin(t * 60) * 0.25);
    }
    else { // 문 앞에 괴물이 서면 그쪽 문 주변이 붉게 깜빡인다
      corridorLamp.color.setHex(0xff3020);
      corridorLamp.position.set(DOOR_X[monSide || fakeSide] || 0, 2.0, -3.0);
      if (hiding && crouchK > 0.3) { // 숙이면 발치가 보여야 한다: 열린 문에서 바닥을 타고 드는 붉은 빛(들어온 동안), 형광등이 바닥에 비친 약한 빛(그 밖)
        const inn = monPos >= 3 && monPhase === 'inside';
        corridorLamp.color.setHex(inn ? 0xff6a48 : 0x9fb8ae); corridorLamp.position.set(LOCKER_X - 0.5, 0.3, -3.36); corridorLamp.intensity = (inn ? 7 + Math.sin(t * 5) * 0.6 : 1.6) * crouchK;
      }
      else corridorLamp.intensity = (monPos >= 3 || fakeSide) && !hiding ? 24 + Math.sin(t * 9) * 18 : hiding && monPos >= 3 && monPhase === 'inside' ? 9 + Math.sin(t * 5) * 4 : 0; // 열린 문으로 붉은 빛이 새어 들어온다
    }
    scene.fog.color.setRGB(0.012 + risk / 2500, 0.018, 0.02); scene.background.copy(scene.fog.color);
  }

  // ── 타이틀 전용 CRT 후처리: 배럴 왜곡(볼록 화면) + 가장자리 색수차. 풀스크린 사각형 1장, 패스 1회.
  const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType });
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), postScene = new THREE.Scene();
  postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: rt.texture }, k: { value: 0.13 }, px: { value: new THREE.Vector2(1 / 1280, 1 / 720) } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float k; uniform vec2 px; varying vec2 vUv;
      void main(){
        vec2 c = vUv * 2.0 - 1.0; float r2 = dot(c, c);
        vec2 uv = c * (1.0 + k * r2) * 0.5 + 0.5;
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
        vec2 ca = c * 0.006 * r2;                                   // 가장자리 색수차
        vec2 bl = vec2(px.x * 1.6, 0.0);                             // 가로 번짐(형광체 번짐)
        vec3 col;
        col.r = (texture2D(tDiffuse, uv + ca).r * 0.6 + texture2D(tDiffuse, uv + ca + bl).r * 0.2 + texture2D(tDiffuse, uv + ca - bl).r * 0.2);
        col.g = (texture2D(tDiffuse, uv).g * 0.6 + texture2D(tDiffuse, uv + bl).g * 0.2 + texture2D(tDiffuse, uv - bl).g * 0.2);
        col.b = (texture2D(tDiffuse, uv - ca).b * 0.6 + texture2D(tDiffuse, uv - ca + bl).b * 0.2 + texture2D(tDiffuse, uv - ca - bl).b * 0.2);
        float lum = dot(col, vec3(0.3, 0.59, 0.11));
        col += col * smoothstep(0.35, 0.9, lum) * 0.25;           // 밝은 곳은 살짝 번져 보이게
        col *= mix(0.55, 1.0, smoothstep(1.5, 0.5, length(c)));  // 가장자리 어두워짐(유리 곡면)
        float tri = mod(gl_FragCoord.x, 3.0);                      // RGB 형광체 마스크
        col *= vec3(tri < 1.0 ? 1.0 : 0.86, tri >= 1.0 && tri < 2.0 ? 1.0 : 0.86, tri >= 2.0 ? 1.0 : 0.86);
        float edge = smoothstep(0.0, 0.012, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
        gl_FragColor = vec4(col * edge, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    depthTest: false, depthWrite: false,
  })));

  // ── 사무실·CCTV 공포 색보정: 렌즈 왜곡·색수차·빛 번짐·탈색·필름 그레인·비네팅 (CCTV는 흑백 야간 카메라). 패스 1회.
  const gradeMat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: rt.texture }, px: { value: new THREE.Vector2(1 / 1280, 1 / 720) }, time: { value: 0 }, cctv: { value: 0 }, danger: { value: 0 }, peep: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 px; uniform float time, cctv, danger, peep; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 c = vUv * 2.0 - 1.0; float r2 = dot(c, c);
        vec2 uv = c * (1.0 + mix(0.035, 0.08, cctv) * r2) * 0.5 + 0.5;            // 렌즈 왜곡 (CCTV 볼록 브라운관 0.08)
        float pd = 0.0;
        if (peep > 0.5) { // 문구멍: 화면 가운데 둥근 어안 렌즈. 밖은 문 안쪽의 어둠
          float asp = px.y / px.x; vec2 sq = asp >= 1.0 ? vec2(asp, 1.0) : vec2(1.0, 1.0 / asp), q = c * sq / 1.08; pd = length(q); // 렌즈 반지름 = 화면 짧은 변의 0.54배(살짝 잘린다)
          if (pd > 1.0) { float rim = smoothstep(1.12, 1.0, pd) * 0.05; gl_FragColor = vec4(vec3(rim * 0.8, rim * 0.7, rim * 0.5), 1.0); return; }
          vec2 s = q * (1.0 + 0.6 * pd * pd) * 0.42;                               // 가운데는 크게, 가장자리는 오므라든다
          uv = 0.5 + s / sq; r2 = pd * pd * 2.0;
        }
        float line = floor(gl_FragCoord.y / 2.0), fr = floor(time * 24.0);
        uv.x += cctv * ((hash(vec2(line, fr)) - 0.5) * 0.0025 + step(0.985, hash(vec2(floor(gl_FragCoord.y / 18.0), fr))) * 0.012); // 영상 흔들림·찢김
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
        vec2 ca = (peep > 0.5 ? (uv - 0.5) * 0.02 * pd * pd : c * 0.004 * r2) * (1.0 - cctv); // 렌즈 가장자리 색 번짐
        vec3 col = vec3(texture2D(tDiffuse, uv + ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - ca).b);
        vec3 bl = vec3(0.0);                                                       // 밝은 곳 번짐 (형광등·모니터·눈)
        for (int i = 0; i < 8; i++) { float a = float(i) * 0.785; vec2 o = vec2(cos(a), sin(a)) * px * 9.0; bl += max(texture2D(tDiffuse, uv + o).rgb - 0.55, 0.0) + max(texture2D(tDiffuse, uv + o * 2.4).rgb - 0.55, 0.0); }
        col += bl * mix(0.05, 0.03, cctv);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        vec3 g = gl_FragColor.rgb;
        float lum = dot(g, vec3(0.299, 0.587, 0.114));
        float grain = hash(gl_FragCoord.xy * 0.71 + fract(time * 7.13) * 91.7) - 0.5;
        if (cctv > 0.5) {
          float l = pow(lum, 0.8) * 1.15 + grain * 0.2;
          l *= 0.82 + 0.18 * step(1.0, mod(gl_FragCoord.y, 3.0));                 // 주사선
          float band = fract(vUv.y * 0.7 - time * 0.09); l *= 0.85 + 0.15 * smoothstep(0.0, 0.08, band); // 흐르는 어두운 띠
          l *= 0.93 + 0.07 * hash(vec2(fr, 3.1));                                  // 프레임 밝기 출렁임
          g = vec3(l * 0.72, l, l * 0.8);
          g *= mix(1.0, 0.15, smoothstep(0.35, 1.9, r2));
        } else {
          g = mix(vec3(lum), g, 0.55);                                             // 탈색
          g *= vec3(0.9, 1.0, 0.95);                                               // 차가운 녹회색
          g = pow(max(g, 0.0), vec3(1.15)) * 1.05;                                 // 암부를 눌러 깊은 그림자
          g += grain * 0.07 * (1.0 - lum * 0.6);                                   // 필름 그레인 (어두운 곳에 더)
          float pulse = 0.65 + 0.35 * sin(time * 6.0);
          g = mix(g, g * vec3(1.7, 0.35, 0.3) + vec3(0.05, 0.0, 0.0), danger * pulse * smoothstep(0.2, 1.5, r2)); // 위험: 가장자리 핏빛
          g *= mix(1.0, 0.2, smoothstep(0.45, 2.0, r2));                            // 비네팅
          if (peep > 0.5) { g *= mix(1.0, 0.0, smoothstep(0.55, 1.0, pd)); g += vec3(0.035, 0.03, 0.02) * smoothstep(0.85, 0.99, pd) * smoothstep(1.0, 0.97, pd); } // 렌즈 테두리 어둠 + 유리 반사 띠
        }
        gl_FragColor = vec4(max(g, 0.0), 1.0);
      }`,
    depthTest: false, depthWrite: false,
  });
  const gradeScene = new THREE.Scene(); gradeScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), gradeMat));

  // 작은 CRT용 복도 영상: CCTV 모드와 같은 조명(IR, 복도등)으로 잠깐 바꿔 찍고 되돌린다. 자기 화면을 찍지 않게 잠시 숨긴다.
  function renderFeed() {
    aimCctv(feedCam, feedSide);
    const mz = monster.position.z, hx = head.rotation.x; if (monster.visible) cctvPose(monster.position);
    const lc = corridorLamp.color.getHex(), lp = corridorLamp.position.clone(), li = corridorLamp.intensity, amb = ambient.intensity;
    corridorLamp.color.setHex(0x9fe8cf); corridorLamp.position.set(DOOR_X[feedSide], 2.55, CCTV_LAMP_Z); corridorLamp.intensity = CCTV_LAMP; ambient.intensity = 0.35;
    setIR(true); camScreen.visible = camLabel.visible = false; scene.fog.density = CCTV_FOG;
    setDetail(true, false); hideWhile(roomOnly, () => { renderer.setRenderTarget(camRT); renderer.render(scene, feedCam); });
    monster.position.z = mz; head.rotation.x = hx;
    setIR(false); camScreen.visible = camLabel.visible = true; scene.fog.density = FOG;
    corridorLamp.color.setHex(lc); corridorLamp.position.copy(lp); corridorLamp.intensity = li; ambient.intensity = amb;
  }
  // 세로 화면: 가로 화각이 45도보다 좁아지지 않게 세로 화각을 넓힌다. 문구멍은 렌즈 지름을 화면 폭에 맞추므로 가로로 같은 각도를 담는다
  let baseFov = 65;
  function fitFov() {
    const a = camera.aspect, rad = Math.PI / 180, v = (half) => (2 * Math.atan(Math.tan(half * rad) / a)) / rad;
    camera.fov = a >= 1 ? baseFov : peep ? v(baseFov / 2) : Math.max(baseFov, v(22.5)); camera.updateProjectionMatrix();
  }
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();

  try { renderer.compile(scene, camera); } catch (e) {}
  return {
    setSize(w, h, scale) {
      postScene.children[0].material.uniforms.px.value.set(1 / Math.round(w * scale), 1 / Math.round(h * scale));
      gradeMat.uniforms.px.value.set(1 / Math.round(w * scale), 1 / Math.round(h * scale));
      renderer.setSize(Math.round(w * scale), Math.round(h * scale), false);
      rt.setSize(Math.round(w * scale), Math.round(h * scale));
      camera.aspect = w / h; fitFov();
    },
    get stats() { const r = renderer.info.render; return { calls: r.calls, triangles: r.triangles }; }, // 디버그: 마지막 프레임 Draw Call·삼각형
    setFpsCap(f) { fpsCap = f; },
    // 벽시계 시각(자정부터 지난 분). 초침은 실제 1초마다 한 칸씩 똑딱 움직인다.
    setClock(min) { clockMin = min; },
    setStage(s, risk) { stage = s; this._risk = risk; },
    setNight(flick, dim) { nightFlick = flick; nightDim = dim; }, // 스테이지 분위기(형광등 깜빡임·밝기)
    doorAngle(k) { return doors[k].angle; },
    setMonster(side, pos, phase = 'wait', inside = 0) { monSide = side; monPos = pos; monPhase = phase; insideU = inside; },   // inside: 사무실에 들어온 뒤 지난 게임 시간(초)
    setCrouch(v) { crouch = v; },
    setCctv(side) { cctv = side; setIR(!!side); scene.fog.density = side ? CCTV_FOG : FOG; baseFov = side ? 70 : 65; fitFov(); },
    setHide(v) { hiding = v; chair.visible = !v; },   // 은신 화면에서는 의자가 틈 앞을 가리지 않게
    setGaze(v) { gaze = v; },
    get gazing() { return gazing; },
    setMess, setTraces,
    // 문구멍(side: 'L'|'R'|null). 화각을 넓혀 셰이더 어안 렌즈가 복도 전체를 담게 한다. dark: 복도 불 꺼짐(괴물이 안 보인다)
    setPeep(side, dark = false) { if (side !== peep) { peep = side; baseFov = side ? 100 : cctv ? 70 : 65; fitFov(); } peepDark = dark; },
    setTitleView(v) { titleView = v; baseFov = v ? 72 : 65; fitFov(); },
    look(nx, ny) { tyaw = nx * 0.6; tpitch = -ny * 0.22; },
    lookBy(dx, dy) { tyaw = Math.min(0.7, Math.max(-0.7, tyaw + dx * 1.1)); tpitch = Math.min(0.25, Math.max(-0.25, tpitch - dy * 0.6)); }, // 터치로 밀기: 화면 폭만큼 밀면 1.1rad
    knockDoor(side = monSide) { if (doors[side]) doors[side].shake = 0.5; },
    setFake(side) { fakeSide = side; },
    // 새 판 시작·메인 메뉴 복귀: 점프 스케어·은신·문·괴물 상태를 처음으로 되돌린다
    reset() {
      jumping = false; jumpT = 0; hiding = false; peep = null; cctv = null; fakeSide = null; monSide = null; monPos = 0; monPhase = 'wait'; burstT0 = 0; huntT0 = 0; insideU = 0; crouch = false; crouchK = 0; jumpLocker = false; lockerAngle = 0; lockerDoor.visible = false; stage = 0;
      monster.visible = false; monster.scale.set(1, 1, 1); monster.rotation.set(0, 0, 0); setIR(false); scene.fog.density = FOG;
      for (const d of Object.values(doors)) { d.angle = 0; d.target = 0; d.shake = 0; d.fast = false; d.pivot.rotation.y = 0; }
      yaw = pitch = tyaw = tpitch = 0; gaze = null; chair.visible = true; setMess('');
    },
    jumpHits: JUMP_HITS,
    debug() { return { jumping, hiding, monsterVisible: monster.visible, monPos, doors: Object.fromEntries(Object.entries(doors).map(([k, d]) => [k, +d.angle.toFixed(2)])) }; },
    startJump(fromLocker = false) { jumping = true; jumpT = 0; jumpLocker = fromLocker; monster.scale.set(1, 1, 1); monster.visible = true; hiding = false; },
    pickAt(cx, cy) {
      const r = canvas.getBoundingClientRect();
      ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects([monitor, screen, locker, camMon, camScreen, doors.L.pivot, doors.R.pivot, ...notePick], true)[0];
      return hit ? hit.object.userData.tag || null : null;
    },
    // 물체가 화면 어디에 보이는지(0~1). 화면 밖이면 가장자리로 붙인다 (첫 노크 아이콘 위치, main.js placeTips)
    spot(k) {
      const p = TIP_SPOT[k].clone().project(camera), c = (v, m) => Math.min(1 - m, Math.max(m, v));
      return [c((p.x + 1) / 2, 0.04), c((1 - p.y) / 2, 0.08)];
    },
    // 큰 CRT 화면: draw(g, w, h)가 축소판 거래 화면을 그린다(main.js drawMini)
    updateScreen(draw, color = '#00E676') {
      draw(screenCv.getContext('2d'), screenCv.width, screenCv.height);
      screenTex.needsUpdate = true; screenGlow.material.color.set(color); monLight.color.set(color);
    },
    update(dt, time) {
      t = time;
      yaw += (tyaw - yaw) * Math.min(1, dt * 6); pitch += (tpitch - pitch) * Math.min(1, dt * 6);
      if (jumping) jumpT += dt;
      if ((feedSwapT += dt) > 5) { feedSwapT = 0; feedSide = feedSide === 'L' ? 'R' : 'L'; drawCamLabel(); } // CCTV 모니터: 5초마다 좌·우 카메라 교대
      { const sTick = Math.floor(t), key = sTick * 100000 + Math.floor(clockMin * 6); if (key !== faceKey) { faceKey = key; drawFace(clockMin, sTick); } }
      dust.rotation.y = Math.sin(t * 0.03) * 0.15; dust.position.y = Math.sin(t * 0.11) * 0.08;
      // 사물함 철문: 'locker' 단계에서 벌컥(빠르게) 열린다
      const lockOpen = hiding && monPhase === 'locker' || jumpLocker;
      crouchK += ((hiding && crouch && !lockOpen ? 1 : 0) - crouchK) * Math.min(1, dt * 14); if (!hiding) crouchK = 0;
      lockerDoor.visible = lockOpen; lockerIn.visible = hiding && !lockOpen && !titleView; lockerFront.visible = !lockOpen && !hiding; lockerAngle = lockOpen ? lockerAngle + (2.1 - lockerAngle) * Math.min(1, dt * 14) : 0;
      lockerDoor.rotation.y = -lockerAngle;
      for (const d of Object.values(doors)) {
        d.angle += (d.target - d.angle) * Math.min(1, dt * (d.fast ? 16 : 5));
        d.shake = Math.max(0, d.shake - dt);
        d.pivot.rotation.y = d.dir * (d.angle + (d.shake > 0 ? Math.sin(t * 70) * 0.03 * (d.shake / 0.5) : 0));
      }
      placeMonster(); setLights(this._risk || 0); updateCamera();
    },
    render(now) {
      if (now - lastRender < 1000 / fpsCap - 1) return;
      lastRender = now;
      const u = gradeMat.uniforms; u.time.value = t; u.cctv.value = cctv ? 1 : 0; u.danger.value = !hiding && !cctv && !peep && (monPos >= 3 || fakeSide) ? 1 : 0; u.peep.value = peep ? 1 : 0;
      if (!cctv && !peep && !hiding && !jumping && now - feedT > (fpsCap > 30 ? 85 : 160)) { feedT = now; renderFeed(); }
      camScreen.material.uniforms.time.value = t;
      const hallView = !!(cctv || peep), doorsOpen = doors.L.angle > 0.01 || doors.R.angle > 0.01;
      const monInHall = monster.visible && !jumping && monster.position.z < -3.95;   // 복도(문 밖)에 있는 괴물
      const behindDoor = !hallView && monInHall && (monPhase === 'wait' || monPhase === 'rattle');   // 사무실 화면: 들어오기 전에는 벌어진 문틈으로도 괴물이 안 보인다(작은 TV·CCTV·문구멍에는 보인다)
      setDetail(hallView, !hallView && (monster.visible && !behindDoor || !doorsOpen));   // (room 빼기, hall 빼기)   // 복도를 볼 땐 사무실 소품을, 괴물이 사무실에 보이거나 문이 닫혀 있으면 복도 디테일을 뺀다
      const shut = (k) => doors[k].angle <= 0.01;   // 닫힌 쪽 복도의 빛 번짐은 문에 가려 안 보인다
      const hidden = hallView ? [...roomOnly, ...hallFx[cctv === 'L' || peep === 'L' ? 'R' : 'L']] : !doorsOpen ? (monInHall ? [...hallOnly, monster] : hallOnly)
        : [...(shut('L') ? hallFx.L : []), ...(shut('R') ? hallFx.R : []), ...(behindDoor ? [monster] : [])];
      hideWhile(hidden, () => { renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.setRenderTarget(null); });
      renderer.render(titleView ? postScene : gradeScene, postCam);
    },
  };
}
