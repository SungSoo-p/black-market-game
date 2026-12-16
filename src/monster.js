// 퉁퉁퉁사후르 (이미지 3 참고): 둥근 모서리의 길쭉한 주황 나무 몸통에 얼굴이 새겨져 있고,
// 찡그린 눈썹·튀어나온 눈·비명 지르는 입·가는 팔다리·앞으로 뻗은 큰 손. 기본 도형만 사용, 재질별로 합쳐 Draw Call 최소화.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Merger, M, limbMatrix } from './mesh-util.js';
import { radial } from './textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const HIP = 0.98; // 상체(head 그룹)의 회전 중심 높이

export function createMonster(T) {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const bodyM = std({ map: T.skin.map, bumpMap: T.skin.bump, bumpScale: 1.5, roughness: 0.62, emissive: 0x7a3208 });
  const limbM = std({ color: 0xe0661c, bumpMap: T.metal.bump, bumpScale: 0.4, roughness: 0.6, emissive: 0x5a2206 });
  const lipM = std({ color: 0x9c3010, roughness: 0.45, emissive: 0x1a0502 });
  const eyeM = std({ color: 0xf3eee2, roughness: 0.12, emissive: 0x2a2a26 });
  const pupilM = new THREE.MeshBasicMaterial({ color: 0x050302 });
  const hiM = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const mouthM = new THREE.MeshBasicMaterial({ color: 0x1c0202 });
  const tongueM = std({ color: 0x6e1010, roughness: 0.35 });
  const teethM = std({ color: 0xd9c793, roughness: 0.35, emissive: 0x1a160c });

  const group = new THREE.Group(), head = new THREE.Group();
  head.position.y = HIP; group.add(head);
  const up = new Merger(), low = new Merger();
  const h = (x, y, z, rx, ry, rz, sx, sy, sz) => M(x, y - HIP, z, rx, ry, rz, sx, sy, sz); // 상체 좌표(월드 높이 기준으로 적고 HIP만큼 내림)
  const sphere = (r, ws = 12, hs = 8) => new THREE.SphereGeometry(r, ws, hs);
  const limb = (m, a, b, r, seg = 8) => {
    const { len, matrix } = limbMatrix(a, b);
    if (m === up) matrix.premultiply(M(0, -HIP, 0));
    m.add(new THREE.CapsuleGeometry(r, len, 3, seg), limbM, matrix);
  };

  // 몸통 = 머리 (높이 0.98~2.13)
  up.add(new RoundedBoxGeometry(0.5, 1.15, 0.42, 3, 0.11), bodyM, h(0, 1.555, 0));
  up.add(sphere(0.085), limbM, h(-0.16, 1.62, 0.17, 0, 0, 0, 1, 1, 0.6));   // 광대
  up.add(sphere(0.085), limbM, h(0.16, 1.62, 0.17, 0, 0, 0, 1, 1, 0.6));

  // 찡그린 눈썹 (안쪽이 내려간 V자)
  up.add(new RoundedBoxGeometry(0.17, 0.05, 0.07, 1, 0.02), limbM, h(-0.1, 1.975, 0.215, -0.2, 0, -0.4));
  up.add(new RoundedBoxGeometry(0.17, 0.05, 0.07, 1, 0.02), limbM, h(0.1, 1.975, 0.215, -0.2, 0, 0.4));

  // 튀어나온 눈 + 붉은 눈가 + 작은 눈동자 + 반사광
  for (const s of [-1, 1]) {
    const x = s * 0.105;
    up.add(sphere(0.074, 16, 12), eyeM, h(x, 1.86, 0.19, 0, 0, 0, 1, 1, 0.78));
    up.add(new THREE.TorusGeometry(0.076, 0.016, 6, 18), lipM, h(x, 1.86, 0.212));
    up.add(sphere(0.031, 10, 8), pupilM, h(x - s * 0.006, 1.855, 0.247, 0, 0, 0, 1, 1, 0.5));
    up.add(sphere(0.008, 6, 4), hiM, h(x - s * 0.006 + 0.012, 1.868, 0.258));
  }

  // 코
  limb(up, V(0, 1.81, 0.225), V(0, 1.69, 0.248), 0.032, 6);
  up.add(sphere(0.046, 10, 8), limbM, h(0, 1.668, 0.24, 0, 0, 0, 1.2, 0.9, 0.9));

  // 비명 지르는 입: 어두운 입속 + 혀 + 입술 + 위·아래 이빨
  up.add(sphere(0.1, 16, 10), mouthM, h(0, 1.5, 0.2, 0, 0, 0, 1.15, 1.05, 0.45));
  up.add(sphere(0.05, 10, 6), tongueM, h(0, 1.43, 0.215, 0, 0, 0, 1.3, 0.45, 0.8));
  up.add(new THREE.TorusGeometry(0.105, 0.024, 8, 22), lipM, h(0, 1.5, 0.222, 0, 0, 0, 1.15, 1.05, 1));
  for (let i = 0; i < 6; i++) { const x = -0.075 + i * 0.03; up.add(new RoundedBoxGeometry(0.025, 0.038, 0.02, 1, 0.006), teethM, h(x, 1.578, 0.238 - x * x * 2.5)); }
  for (let i = 0; i < 5; i++) { const x = -0.06 + i * 0.03; up.add(new RoundedBoxGeometry(0.025, 0.032, 0.02, 1, 0.006), teethM, h(x, 1.425, 0.236 - x * x * 2.5)); }

  // 팔: 오른팔은 카메라 쪽으로 높이 뻗고, 왼팔은 낮게 뻗는다
  const arm = (sh, el, wr, palm, palmRx) => {
    limb(up, sh, el, 0.04); limb(up, el, wr, 0.035);
    up.add(sphere(0.045, 8, 6), limbM, h(el.x, el.y, el.z));
    up.add(sphere(0.07, 12, 8), limbM, h(palm.x, palm.y, palm.z, palmRx, 0, 0, 1, 1.15, 0.45));
    for (const [i, th] of [-0.55, -0.18, 0.18, 0.55].entries()) { // 활짝 편 손가락
      const base = V(palm.x - 0.048 + i * 0.032, palm.y + 0.07, palm.z + 0.01);
      const len = [0.1, 0.13, 0.125, 0.095][i];
      limb(up, base, base.clone().add(V(Math.sin(th), Math.cos(th), 0.25).normalize().multiplyScalar(len)), 0.016, 6);
    }
    const tb = V(palm.x - Math.sign(palm.x) * 0.06, palm.y - 0.01, palm.z + 0.01); // 엄지
    limb(up, tb, tb.clone().add(V(-Math.sign(palm.x) * 0.075, 0.035, 0.03)), 0.018, 6);
  };
  arm(V(0.27, 1.45, 0.02), V(0.42, 1.56, 0.2), V(0.45, 1.84, 0.4), V(0.46, 1.92, 0.44), -0.35);
  arm(V(-0.27, 1.45, 0.02), V(-0.42, 1.22, 0.16), V(-0.45, 1.3, 0.4), V(-0.46, 1.37, 0.45), -0.2);

  // 다리 (가늘고 무릎이 살짝 굽음) + 발
  for (const s of [-1, 1]) {
    const hip = V(s * 0.12, 1.0, 0), knee = V(s * 0.15, 0.55, 0.07), ank = V(s * 0.13, 0.09, 0);
    limb(low, hip, knee, 0.05); limb(low, knee, ank, 0.042);
    low.add(sphere(0.05, 8, 6), limbM, M(knee.x, knee.y, knee.z));
    low.add(sphere(0.07, 10, 6), limbM, M(s * 0.13, 0.045, 0.07, 0, 0, 0, 0.9, 0.5, 1.6));
  }

  up.build(head); low.build(group);
  // 바닥 그림자(가짜): 실시간 그림자 대신 반투명 원판
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: radial('rgba(0,0,0,0.75)', 'rgba(0,0,0,0)'), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.012; group.add(shadow);
  return { group, head };
}
