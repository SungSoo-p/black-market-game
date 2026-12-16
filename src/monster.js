// 퉁퉁퉁사후르 (공포판, 직접 만든 모델): 울퉁불퉁한 그을린 통나무 몸통(정수리는 쪼개진 나무 가시)에 얼굴이 새겨져 있고,
// 찡그린 눈썹·튀어나온 눈·비명 지르는 입·가는 팔다리·앞으로 뻗은 큰 손. 기본 도형만 사용, 재질별로 합쳐 Draw Call 최소화.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Merger, M, limbMatrix } from './mesh-util.js';
import { radial } from './textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const HIP = 0.98; // 상체(head 그룹)의 회전 중심 높이

export function createMonster(T) {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  // 그을린 나무: 색·요철·거칠기 지도를 따로 쓴다(숯 조각은 은빛 광택, 균열 속은 깊고 거칠다)
  const bodyM = std({ map: T.skin.map, bumpMap: T.skin.bump, bumpScale: 3, roughnessMap: T.skin.rough, roughness: 1, emissive: 0x1e0803 });
  const limbM = std({ map: T.bark.map, bumpMap: T.bark.bump, bumpScale: 2.5, roughnessMap: T.bark.rough, roughness: 1, emissive: 0x160502 });
  const lipM = std({ color: 0x1a0605, bumpMap: T.bark.bump, bumpScale: 1.5, roughness: 0.55, emissive: 0x0d0201 });
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xff1408 });                // 어둠 속에서도 빛나는 빨간 눈
  const pupilM = new THREE.MeshBasicMaterial({ color: 0x050302 });
  const hiM = new THREE.MeshBasicMaterial({ color: 0xff8a70 });
  const mouthM = new THREE.MeshBasicMaterial({ color: 0x1c0202 });
  const tongueM = std({ color: 0x3a0707, roughness: 0.22 });   // 젖은 혀
  const teethM = std({ color: 0x8a7a50, bumpMap: T.bark.bump, bumpScale: 1, roughness: 0.4, emissive: 0x0e0c06 }); // 누렇게 쪼개진 나무 이빨

  const group = new THREE.Group(), head = new THREE.Group();
  head.position.y = HIP; group.add(head);
  const up = new Merger(), low = new Merger();
  const h = (x, y, z, rx, ry, rz, sx, sy, sz) => M(x, y - HIP, z, rx, ry, rz, sx, sy, sz); // 상체 좌표(월드 높이 기준으로 적고 HIP만큼 내림)
  const sphere = (r, ws = 12, hs = 8) => new THREE.SphereGeometry(r, ws, hs);
  const along = (m, geo, mat, a, b) => { // a→b 방향으로 세운 도형(원기둥·원뿔은 +y가 b쪽)
    const { len, matrix } = limbMatrix(a, b);
    if (m === up) matrix.premultiply(M(0, -HIP, 0));
    m.add(geo(len), mat, matrix);
  };
  const limb = (m, a, b, r, seg = 6, cap = 2) => along(m, (len) => new THREE.CapsuleGeometry(r, len, cap, seg), limbM, a, b);
  // 부러진 잔가지·나무 가시: 끝이 뾰족한 가는 원뿔
  const twig = (m, a, b, r) => along(m, (len) => new THREE.ConeGeometry(r, len, 5, 1), limbM, a, b);
  // 통나무가 매끈한 상자처럼 보이지 않게 꼭짓점을 위치 기준으로 살짝 울퉁불퉁하게(같은 위치는 같은 양만큼 움직여 틈이 안 생긴다)
  const gnarl = (geo, amt, front) => {
    const p = geo.attributes.position;
    const hs = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v) - 0.5; };
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = z > front ? 0.25 : 1;
      const rx = Math.round(x * 1e4) / 1e4, ry = Math.round(y * 1e4) / 1e4, rz = Math.round(z * 1e4) / 1e4;
      p.setXYZ(i, x + hs(rx, ry, rz) * amt * k, y + hs(ry, rz, rx) * amt * 0.6 * k, z + hs(rz, rx, ry) * amt * k);
    }
    return geo;
  };

  // 몸통 = 머리 (높이 0.98~2.13)
  up.add(gnarl(new RoundedBoxGeometry(0.5, 1.15, 0.42, 2, 0.11), 0.03, 0.15), bodyM, h(0, 1.555, 0));
  // 정수리: 부러진 통나무 끝처럼 쪼개진 나무 가시가 삐죽 솟는다
  for (const [x, z, ht, lean] of [[-0.17, 0.05, 0.1, -0.3], [-0.07, -0.08, 0.16, 0.1], [0.04, 0.07, 0.09, 0.2], [0.13, -0.05, 0.13, 0.35], [0.2, 0.09, 0.07, 0.5], [-0.02, -0.15, 0.08, -0.15]]) {
    const a = V(x, 2.1, z); twig(up, a, a.clone().add(V(Math.sin(lean) * ht * 0.8, ht * 0.8, Math.sin(lean * 0.7) * ht * 0.3)), 0.03);
  }
  up.add(sphere(0.085, 8, 6), limbM, h(-0.16, 1.62, 0.17, 0, 0, 0, 1, 1, 0.6));   // 광대
  up.add(sphere(0.085, 8, 6), limbM, h(0.16, 1.62, 0.17, 0, 0, 0, 1, 1, 0.6));

  // 찡그린 눈썹 (안쪽이 내려간 V자)
  up.add(new THREE.BoxGeometry(0.19, 0.065, 0.08), limbM, h(-0.1, 1.955, 0.215, -0.25, 0, -0.5));
  up.add(new THREE.BoxGeometry(0.19, 0.065, 0.08), limbM, h(0.1, 1.955, 0.215, -0.25, 0, 0.5));

  // 튀어나온 눈 + 붉은 눈가 + 작은 눈동자 + 반사광
  for (const s of [-1, 1]) {
    const x = s * 0.105;
    up.add(sphere(0.066, 12, 8), eyeM, h(x, 1.855, 0.19, 0, 0, 0, 1, 0.85, 0.78));
    up.add(new THREE.TorusGeometry(0.07, 0.02, 5, 14), mouthM, h(x, 1.855, 0.21, 0, 0, 0, 1, 0.85, 1));
    up.add(sphere(0.026, 8, 6), pupilM, h(x - s * 0.004, 1.85, 0.245, 0, 0, 0, 0.55, 1.3, 0.5));
    up.add(sphere(0.007, 6, 4), hiM, h(x - s * 0.004 + 0.012, 1.864, 0.255));
  }

  // 코
  limb(up, V(0, 1.81, 0.225), V(0, 1.69, 0.248), 0.032, 5, 1);
  up.add(sphere(0.046, 8, 6), limbM, h(0, 1.668, 0.24, 0, 0, 0, 1.2, 0.9, 0.9));

  // 비명 지르는 입: 어두운 입속 + 혀 + 입술 + 위·아래 이빨
  up.add(sphere(0.1, 12, 8), mouthM, h(0, 1.5, 0.2, 0, 0, 0, 1.15, 1.05, 0.45));
  up.add(sphere(0.05, 8, 5), tongueM, h(0, 1.43, 0.215, 0, 0, 0, 1.3, 0.45, 0.8));
  up.add(new THREE.TorusGeometry(0.105, 0.024, 6, 16), lipM, h(0, 1.5, 0.222, 0, 0, 0, 1.15, 1.05, 1));
  // 이빨: 길이·기울기가 제각각인 쪼개진 나무 조각
  const tw = [0.9, 1.25, 0.8, 1.1, 1.35, 0.85], tr = [0.15, -0.1, 0.22, -0.18, 0.08, -0.25];
  for (let i = 0; i < 6; i++) { const x = -0.075 + i * 0.03, ht = 0.038 * tw[i]; up.add(new THREE.BoxGeometry(0.024, ht, 0.02), teethM, h(x, 1.597 - ht / 2, 0.238 - x * x * 2.5, 0, 0, tr[i])); }
  for (let i = 0; i < 5; i++) { const x = -0.06 + i * 0.03, ht = 0.032 * tw[5 - i]; up.add(new THREE.BoxGeometry(0.024, ht, 0.02), teethM, h(x, 1.409 + ht / 2, 0.236 - x * x * 2.5, 0, 0, tr[i + 1])); }

  // 팔: 어깨를 축으로 따로 움직이는 두 팔(걸을 때 앞뒤로 흔든다). +x 팔은 나무 방망이를 쥐고, -x 팔은 빈손.
  // 팔 좌표: 어깨가 원점, 아래(-y)로 늘어진다. rotation.x가 음수면 앞(+z)으로 든다.
  const batM = std({ color: 0x8a6440, bumpMap: T.bark.bump, bumpScale: 1.2, roughnessMap: T.bark.rough, roughness: 1, emissive: 0x120804 }); // 손때 묻은 낡은 방망이
  const arms = {}, grip = new THREE.Group();
  for (const s of [1, -1]) {
    const pivot = new THREE.Group(); pivot.position.set(s * 0.27, 1.45 - HIP, 0.02); head.add(pivot);
    const am = new Merger(), A = (geo, mat, m) => am.add(geo, mat, m);
    const cap = (a, b, r, seg = 6, c = 2) => { const { len, matrix } = limbMatrix(a, b); A(new THREE.CapsuleGeometry(r, len, c, seg), limbM, matrix); };
    const sh = V(0, 0, 0), el = V(s * 0.04, -0.32, 0.02), wr = V(s * 0.03, -0.6, 0.07);
    cap(sh, el, 0.04); cap(el, wr, 0.035); A(sphere(0.045, 7, 5), limbM, M(el.x, el.y, el.z));
    const mid = sh.clone().lerp(el, 0.55), tw = limbMatrix(mid, mid.clone().add(V(s * 0.06, -0.02, -0.05)));
    A(new THREE.ConeGeometry(0.014, tw.len, 5, 1), limbM, tw.matrix);                        // 팔에 부러진 잔가지
    if (s === 1) { // 방망이 쥔 주먹
      grip.position.set(wr.x, wr.y - 0.05, wr.z + 0.01); pivot.add(grip);
      { // 손잡이를 감아쥔 손(grip 기준이라 방망이와 함께 움직인다): 손등은 바깥(+x), 네 손가락은 손잡이를 앞으로 감아 반대편까지 돌아오고 엄지는 반대 방향으로 검지 위를 덮는다
        const hm = new Merger(), H = (geo, m) => hm.add(geo, limbM, m);
        const hcap = (a, b, r) => { const { len, matrix } = limbMatrix(a, b); H(new THREE.CapsuleGeometry(r, len, 1, 5), matrix); };
        const rAt = (y) => 0.03 + 0.05 * (0.06 - y) / 1.12;                                   // 그 높이의 손잡이 반지름
        const around = (y, deg, out) => { const t = deg * Math.PI / 180, R = rAt(y) + out; return V(R * Math.cos(t), y, R * Math.sin(t)); };
        H(sphere(0.05, 8, 6), M(0.05, -0.035, -0.005, 0, 0, 0, 0.55, 1.25, 0.95));            // 손바닥·손등 덩어리
        H(sphere(0.04, 7, 5), M(0.03, 0.03, 0, 0, 0, 0, 0.8, 0.8, 0.8));                     // 손목과 이어지는 부분
        [0.012, -0.018, -0.047, -0.074].forEach((y, i) => {                                    // 검지(위)~새끼(아래)
          const r = [0.0145, 0.015, 0.0145, 0.013][i], o = r * 0.9, end = [255, 265, 262, 250][i];
          const pts = [20, 95, 175, end].map((d) => around(y, d, o));                         // 너클 → 첫마디 → 가운데마디 → 끝마디
          H(sphere(r * 1.25, 6, 4), M(pts[0].x, pts[0].y, pts[0].z));                           // 너클
          for (let k = 0; k < 3; k++) { hcap(pts[k], pts[k + 1], r * (1 - k * 0.1)); if (k) H(sphere(r * 1.12, 6, 4), M(pts[k].x, pts[k].y, pts[k].z)); }
        });
        const tp = [V(0.055, 0.0, -0.045), around(0.03, -85, 0.016), around(0.03, -150, 0.015)];   // 엄지: 손바닥 뒤쪽에서 반대로 감아 검지 위를 누른다
        hcap(tp[0], tp[1], 0.017); H(sphere(0.019, 6, 4), M(tp[1].x, tp[1].y, tp[1].z)); hcap(tp[1], tp[2], 0.015);
        hm.build(grip);
      }
      const bm = new Merger();                                                                   // 방망이: 손잡이(위)→굵은 끝(아래)
      bm.add(new THREE.CylinderGeometry(0.03, 0.08, 1.12, 8, 1), batM, M(0, -0.5, 0));
      bm.add(new THREE.CylinderGeometry(0.044, 0.044, 0.025, 8), batM, M(0, 0.07, 0));          // 손잡이 끝 마개
      bm.add(sphere(0.08, 8, 4), batM, M(0, -1.06, 0, 0, 0, 0, 1, 0.45, 1));                       // 둥근 끝
      bm.build(grip);
    } else { // 빈손: 축 늘어진 손가락
      const palm = V(wr.x, wr.y - 0.07, wr.z + 0.01);
      A(sphere(0.07, 8, 6), limbM, M(palm.x, palm.y, palm.z, 0, 0, 0, 0.45, 1.15, 1));
      // 손가락: 마디 세 개(첫마디·가운데마디·끝마디)가 관절마다 손바닥 쪽으로 조금씩 더 굽는다. 관절은 옹이처럼 불룩하다
      const curlDir = V(-s, 0, 0);   // 손바닥이 향하는 쪽(몸 안쪽)으로 굽는다
      const finger = (base, dir, lens, r0, bends) => {
        let p = base, d = dir.clone().normalize(), r = r0;
        lens.forEach((len, k) => {
          d = d.clone().add(curlDir.clone().multiplyScalar(Math.tan(bends[k]))).normalize();
          const q = p.clone().add(d.clone().multiplyScalar(len));
          cap(p, q, r, 5, 1);
          if (k < lens.length - 1) A(sphere(r * 1.18, 6, 4), limbM, M(q.x, q.y, q.z));   // 관절 마디
          p = q; r *= 0.84;
        });
        const nail = limbMatrix(p, p.clone().add(d.multiplyScalar(0.018))); A(new THREE.ConeGeometry(r * 0.9, nail.len, 5, 1), limbM, nail.matrix); // 끝은 짧은 나무 손톱
      };
      [[-0.26, 0.9], [-0.08, 1.0], [0.1, 0.97], [0.28, 0.8]].forEach(([th, k], i) => {   // 검지~새끼: 가운데 손가락이 가장 길다
        const base = V(palm.x, palm.y - 0.065, palm.z - 0.036 + i * 0.024);
        A(sphere(0.018, 6, 4), limbM, M(base.x, base.y, base.z));                               // 손등 관절(너클)
        finger(base, V(-s * 0.1, -1, th), [0.05 * k, 0.038 * k, 0.03 * k], 0.016, [0.12, 0.32, 0.38]);
      });
      finger(V(palm.x - s * 0.01, palm.y - 0.02, palm.z + 0.05), V(-s * 0.25, -0.55, 1), [0.045, 0.036], 0.018, [0.1, 0.35]);   // 엄지: 두 마디, 옆으로 벌어졌다가 손바닥 쪽으로 굽는다
    }
    am.build(pivot); arms[s === 1 ? 'bat' : 'free'] = pivot;
  }
  // 팔 자세: bat/free = 어깨 앞뒤 각도(rotation.x), g = 방망이 각도(팔 기준, 음수면 앞으로 기운다), spread = 겨드랑이 벌림
  const setArms = (bat, free, g = -0.95, spread = 0.12, spreadFree = spread) => {
    arms.bat.rotation.set(bat, 0, spread); arms.free.rotation.set(free, 0, -spreadFree); grip.rotation.x = g;
  };
  setArms(0, 0);

  // 다리 (가늘고 무릎이 살짝 굽음) + 발
  for (const s of [-1, 1]) {
    const hip = V(s * 0.12, 1.0, 0), knee = V(s * 0.15, 0.55, 0.07), ank = V(s * 0.13, 0.09, 0);
    limb(low, hip, knee, 0.05); limb(low, knee, ank, 0.042);
    low.add(sphere(0.05, 7, 5), limbM, M(knee.x, knee.y, knee.z));
    const mid = knee.clone().lerp(ank, 0.4); twig(low, mid, mid.clone().add(V(s * 0.07, 0.03, 0.02)), 0.016); // 정강이 잔가지
    low.add(sphere(0.07, 8, 5), limbM, M(s * 0.13, 0.045, 0.07, 0, 0, 0, 0.9, 0.5, 1.6));
  }

  up.build(head); low.build(group);
  // 눈 주변 붉은 광채(가짜 빛 번짐)
  const glowTex = radial('rgba(255,255,255,1)', 'rgba(255,255,255,0)');
  for (const s of [-1, 1]) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff1000, opacity: 0.75, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sp.position.set(s * 0.105, 1.855 - HIP, 0.26); sp.scale.set(0.34, 0.26, 1); head.add(sp);
  }
  // 바닥 그림자(가짜): 실시간 그림자 대신 반투명 원판
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: radial('rgba(0,0,0,0.75)', 'rgba(0,0,0,0)'), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.012; group.add(shadow);
  // CCTV(적외선 카메라) 시점: 어두운 몸통에도 윤곽이 보이도록 몸을 밝히고 눈 광채를 키운다
  const glows = head.children.filter((c) => c.isSprite);
  const setIR = (on) => {
    bodyM.emissive.setHex(on ? 0x6a4a3a : 0x1e0803); batM.emissive.setHex(on ? 0x6a5030 : 0x120804); limbM.emissive.setHex(on ? 0x5a4030 : 0x160502); lipM.emissive.setHex(on ? 0x3a2a22 : 0x0d0201);
    for (const g of glows) { g.scale.set(on ? 0.7 : 0.34, on ? 0.5 : 0.26, 1); g.material.opacity = on ? 1 : 0.75; }
  };
  return { group, head, setIR, setArms };
}
