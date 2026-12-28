// 퉁퉁퉁사후르 (공포판, 직접 만든 모델): 울퉁불퉁한 그을린 통나무 몸통(정수리는 쪼개진 나무 가시)에 얼굴이 새겨져 있고,
// 찡그린 눈썹·튀어나온 눈·비명 지르는 입·가는 팔다리·앞으로 뻗은 큰 손. 기본 도형만 사용, 재질별로 합쳐 Draw Call 최소화.
// 뼈대와 움직임은 motion.js. 여기서는 그 뼈에 붙일 모양만 만든다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Merger, M, limbMatrix, tint } from './mesh-util.js';
import { radial } from './textures.js';
import { createRig, HIP } from './motion.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 발의 뼈대: 발가락 다섯과 뒤꿈치 가시. 발목 기준 [바깥쪽 x, 높이 y, 앞쪽 z, 굵기 r]이고 마지막 점은 발톱 끝이다.
// 모델(아래 '다리 + 발')과 바닥의 발자국(office.js)이 같은 값을 써서 모양이 늘 같다
export const FOOT_RAYS = (() => {
  const toe = [[-0.01, 0.086, 0.031], [0.05, 0.068, 0.021], [0.098, 0.07, 0.025], [0.134, 0.05, 0.0135], [0.168, 0.058, 0.0195], [0.194, 0.036, 0.0125], [0.252, 0.002, 0]];   // [앞으로, 높이, 굵기]: 굵은 점이 불거진 마디
  const rays = [[-0.34, 0.93, 1.08, [0, 0, 0.002, -0.004, -0.007, -0.003, 0.006]], [-0.13, 1.08, 0.92, [0, 0, -0.003, 0.003, 0.008, 0.006, -0.005]], [0.09, 1.02, 0.9, [0, 0, 0.004, 0, -0.007, -0.005, 0.004]], [0.31, 0.92, 0.88, [0, 0, -0.002, 0.004, 0.006, 0.002, -0.006]], [0.57, 0.74, 0.86, [0, 0, 0.004, 0.009, 0.012, 0.005, -0.008]]]   // [벌어진 각도, 길이, 굵기, 마디마다 비틀린 정도]: 엄지(안쪽) → 새끼(바깥쪽)
    .map(([a, k, f, w], i) => toe.map(([d, y, r], j) => [Math.sin(a) * d * k + Math.cos(a) * w[j] + (i - 2) * 0.014, y, Math.cos(a) * d * k, r * f]));
  rays.push([[0, 0.092, 0.012, 0.036], [0.002, 0.05, -0.038, 0.031], [-0.003, 0.026, -0.07, 0.017], [0.004, 0.003, -0.118, 0]]);   // 뒤꿈치 가시
  return rays;
})();

export function createMonster(T) {
  // 괴물 전용 보조광: 어느 화면에서든 얼굴과 몸의 굴곡이 드러나게 옆·아래에서 비추는 빛 하나와, 뒤쪽 어둠에서 떼어 내는 옅은 테두리 빛.
  // 씬의 광원 수를 늘리지 않고 괴물 재질에서만 계산한다. uKeyP.w: 1 = 그 자리의 등(거리만큼 어두워진다), 0 = 그 방향에서 오는 고른 빛
  // uShade: 1 = 그대로, 0 = 어둠 속(복도에서 나타나고 사라질 때)
  const key = { uKeyP: { value: new THREE.Vector4(0, 1, 1, 0) }, uKeyC: { value: new THREE.Color(0, 0, 0) }, uRimC: { value: new THREE.Color(0, 0, 0) }, uShade: { value: 1 } };
  const std = (o) => { const m = new THREE.MeshStandardMaterial(o); m.customProgramCacheKey = () => 'monster';
    m.onBeforeCompile = (s) => { Object.assign(s.uniforms, key); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uKeyP; uniform vec3 uKeyC, uRimC; uniform float uShade;').replace('#include <opaque_fragment>', 'outgoingLight *= uShade;\n#include <opaque_fragment>').replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
        vec3 keyV = ( viewMatrix * uKeyP ).xyz - geometryPosition * uKeyP.w; float keyD = length( keyV );
        directLight.direction = keyV / keyD; directLight.color = uKeyC / mix( 1.0, keyD * keyD + 0.15, uKeyP.w ); directLight.visible = true;
        RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
        reflectedLight.directDiffuse += uRimC * pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), 3.0 );`); };
    return m; };
  const setKey = (x, y, z, w, hex = 0, k = 0, rim = 0) => { key.uKeyP.value.set(x, y, z, w); key.uKeyC.value.setHex(hex).multiplyScalar(k); key.uRimC.value.setHex(hex).multiplyScalar(rim); };
  // 그을린 나무: 색·요철·거칠기 지도를 따로 쓴다(숯 조각은 은빛 광택, 균열 속은 깊고 거칠다)
  const bodyM = std({ map: T.skin.map, bumpMap: T.skin.bump, bumpScale: 3, roughnessMap: T.skin.rough, roughness: 1, emissive: 0x1e0803 });
  const limbM = std({ map: T.bark.map, bumpMap: T.bark.bump, bumpScale: 2.5, roughnessMap: T.bark.rough, roughness: 1, emissive: 0x160502, vertexColors: true });   // 정점 색은 발톱만 밝게 할 때 쓴다(나머지는 흰색 = 그대로)
  // 눈·눈동자·하이라이트·입속(빛을 받지 않는 색)은 정점 색 재질 하나, 입술·혀·이빨(젖은 광택)도 하나로 합쳐 Draw Call을 줄인다
  const glowM = new THREE.MeshBasicMaterial({ vertexColors: true });
  const wetM = std({ vertexColors: true, bumpMap: T.bark.bump, bumpScale: 1.2, roughness: 0.4, emissive: 0x0d0201 });
  const C = (geo, hex) => tint(geo.index ? geo.toNonIndexed() : geo, hex);
  // 빛을 받지 않는 눈알에 정점 색으로 둥근 명암을 넣는다: 앞을 보는 가운데는 밝고 가장자리는 어둡다
  const ball = (geo, mid, rim) => { const g = geo.toNonIndexed(), p = g.attributes.position, a = new THREE.Color(mid), b = new THREE.Color(rim), c = new THREE.Color(), col = []; for (let i = 0; i < p.count; i++) { const z = Math.max(0, p.getZ(i) / Math.hypot(p.getX(i), p.getY(i), p.getZ(i))); c.copy(b).lerp(a, Math.min(1, z * 1.15) ** 1.6); col.push(c.r, c.g, c.b); } g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g; };
  const eyeM = glowM, pupilM = glowM, hiM = glowM, mouthM = glowM, tongueM = wetM, lipM = wetM, teethM = wetM;

  const rig = createRig(), { group, head } = rig;
  // 나무 조각(limbM)은 저마다 따라갈 뼈를 적어 스킨 메시 하나로 합친다: 관절마다 따로 움직여도 Draw Call은 하나다. at = 그 조각의 좌표를 적은 기준점(모델 좌표)
  const wood = [], on = (bone, at = V(0, 0, 0)) => ({ add(geo, mat, matrix) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(), n = g.attributes.position.count, b = rig.bones.indexOf(bone);
    if (matrix) g.applyMatrix4(matrix); g.translate(at.x, at.y, at.z); if (!g.attributes.color) tint(g, 0xffffff);
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(n * 4).map((_, i) => (i % 4 ? 0 : b)), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => (i % 4 ? 0 : 1)), 4));
    wood.push(g); return this;
  } });
  const face = new Merger(), faceWood = on(head, V(0, HIP, 0)), up = { add: (geo, mat, matrix) => (mat === limbM ? faceWood : face).add(geo, mat, matrix) };   // 상체: 몸통·눈·입은 상체 뼈에 바로 붙인다
  const h = (x, y, z, rx, ry, rz, sx, sy, sz) => M(x, y - HIP, z, rx, ry, rz, sx, sy, sz); // 상체 좌표(월드 높이 기준으로 적고 HIP만큼 내림)
  const sphere = (r, ws = 12, hs = 8) => new THREE.SphereGeometry(r, ws, hs);
  // 앞쪽 절반만 있는 공: 뒤가 몸통에 파묻혀 안 보이는 눈·볼·입속용(보이는 면은 sphere와 같다). 그만큼 발가락에 쓴다
  const dome = (r, ws, hs) => { const g = new THREE.SphereGeometry(r, ws / 2, hs, 0, Math.PI), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) / 2); return g; };
  const along = (m, geo, mat, a, b) => { // a→b 방향으로 세운 도형(원기둥·원뿔은 +y가 b쪽)
    const { len, matrix } = limbMatrix(a, b);
    if (m === up) matrix.premultiply(M(0, -HIP, 0));
    m.add(geo(len), mat, matrix);
  };
  const limb = (m, a, b, r, seg = 6, cap = 2) => along(m, (len) => new THREE.CapsuleGeometry(r, len, cap, seg), limbM, a, b);
  // 마디마다 굵기가 다른 관(발가락): 점마다 고리를 두르고 끝은 발톱으로 뾰족하게 모은다
  const root = (m, pts, sides = 5) => {
    const pos = [], uv = [], col = [], idx = [], n = pts.length, W = sides + 1; let len = 0;
    pts.forEach(([x, y, z, r], i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], t = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), sd = V(0, 1, 0).cross(t).normalize(), upv = t.clone().cross(sd);
      if (i) len += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1], z - pts[i - 1][2]);
      const claw = i === n - 1 ? [2.6, 2.2, 1.6] : i === n - 2 ? [1.5, 1.3, 1.05] : [1, 1, 1];
      for (let j = 0; j < W; j++) { const q = j / sides * Math.PI * 2 - Math.PI / 2, c = Math.cos(q) * r, s = Math.sin(q) * r; pos.push(x + sd.x * c + upv.x * s, y + sd.y * c + upv.y * s, z + sd.z * c + upv.z * s); uv.push(j / sides, len * 4); col.push(...claw); }
      if (i) for (let j = 0; j < sides; j++) { const c = i * W + j, p = c - W; idx.push(p, p + 1, c); if (i < n - 1) idx.push(p + 1, c + 1, c); }
    });
    const g = new THREE.BufferGeometry(); for (const [k, v, d] of [['position', pos, 3], ['uv', uv, 2], ['color', col, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, d));
    g.setIndex(idx); g.computeVertexNormals(); m.add(g, limbM);
  };
  // 부러진 잔가지·나무 가시: 끝이 뾰족한 가는 원뿔
  const twig = (m, a, b, r) => along(m, (len) => new THREE.ConeGeometry(r, len, 5, 1), limbM, a, b);
  // 통나무 몸통: 단면이 둥근 네모(초타원)인 기둥. 앞·옆·뒤 네 쪽에 무늬를 한 장씩 펴고 위아래는 둥글게 오므린다
  const log = (a, b, ht, seg = 5, rows = 7, e = 2.5) => {
    const pos = [], uv = [], idx = [];
    for (let f = 0; f < 4; f++) {
      const o = pos.length / 3;
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) {
        const q = (f + i / seg - 0.5) * Math.PI / 2, s = Math.sin(q), c = Math.cos(q), r = (Math.abs(s) ** e + Math.abs(c) ** e) ** (-1 / e), v = j / rows, k = j === 0 || j === rows ? 0.8 : 1;
        pos.push(a * s * r * k, (v - 0.5) * ht, b * c * r * k); uv.push(i / seg, v);
        if (j < rows && i < seg) { const p = o + j * (seg + 1) + i, n = p + seg + 1; idx.push(p, p + 1, n, p + 1, n + 1, n); }
      }
      for (const j of [0, rows]) { const m = pos.length / 3; pos.push(0, (j ? 0.515 : -0.5) * ht, 0); uv.push(0.5, j ? 1 : 0); for (let i = 0; i < seg; i++) { const p = o + j * (seg + 1) + i; idx.push(...(j ? [p, p + 1, m] : [p + 1, p, m])); } }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
  };
  // 같은 자리의 꼭짓점은 법선을 합쳐 이음매 없이 매끈하게 비춘다
  const smooth = (g) => { g.computeVertexNormals(); const p = g.attributes.position, n = g.attributes.normal, at = new Map(), key = (i) => [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1e4)).join(); for (let i = 0; i < p.count; i++) { const k = key(i), s = at.get(k) || new THREE.Vector3(); at.set(k, s.add(V(n.getX(i), n.getY(i), n.getZ(i)))); } for (let i = 0; i < p.count; i++) { const s = at.get(key(i)).clone().normalize(); n.setXYZ(i, s.x, s.y, s.z); } return g; };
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
  up.add(smooth(gnarl(log(0.262, 0.222, 1.15), 0.034, 0.15)), bodyM, h(0, 1.555, 0));
  // 정수리: 부러진 통나무 끝처럼 쪼개진 나무 가시가 삐죽 솟는다
  for (const [x, z, ht, lean] of [[-0.17, 0.05, 0.1, -0.3], [-0.07, -0.08, 0.16, 0.1], [0.04, 0.07, 0.09, 0.2], [0.13, -0.05, 0.13, 0.35], [0.2, 0.09, 0.07, 0.5], [-0.02, -0.15, 0.08, -0.15]]) {
    const a = V(x, 2.1, z); twig(up, a, a.clone().add(V(Math.sin(lean) * ht * 0.8, ht * 0.8, Math.sin(lean * 0.7) * ht * 0.3)), 0.03);
  }
  up.add(dome(0.085, 8, 6), limbM, h(-0.16, 1.62, 0.17, 0, 0, 0, 1, 1, 0.6));   // 광대
  up.add(dome(0.085, 8, 6), limbM, h(0.16, 1.62, 0.17, 0, 0, 0, 1, 1, 0.6));

  // 찡그린 눈썹 (안쪽이 내려간 V자)
  up.add(new THREE.BoxGeometry(0.19, 0.065, 0.08), limbM, h(-0.1, 1.955, 0.215, -0.25, 0, -0.5));
  up.add(new THREE.BoxGeometry(0.19, 0.065, 0.08), limbM, h(0.1, 1.955, 0.215, -0.25, 0, 0.5));

  // 튀어나온 눈 + 붉은 눈가 + 작은 눈동자 + 반사광
  for (const s of [-1, 1]) {
    const x = s * 0.105;
    up.add(ball(dome(0.066, 12, 8), 0xff3a14, 0x4a0301), eyeM, h(x, 1.855, 0.19, 0, 0, 0, 1, 0.85, 0.78));
    up.add(C(new THREE.TorusGeometry(0.07, 0.02, 4, 12), 0x1c0202), mouthM, h(x, 1.855, 0.21, 0, 0, 0, 1, 0.85, 1));
    up.add(C(dome(0.026, 8, 6), 0x050302), pupilM, h(x - s * 0.004, 1.85, 0.245, 0, 0, 0, 0.55, 1.3, 0.5));
    up.add(C(dome(0.007, 6, 4), 0xff8a70), hiM, h(x - s * 0.004 + 0.012, 1.864, 0.255));
  }

  // 코
  limb(up, V(0, 1.81, 0.225), V(0, 1.69, 0.248), 0.032, 5, 1);
  up.add(sphere(0.046, 8, 6), limbM, h(0, 1.668, 0.24, 0, 0, 0, 1.2, 0.9, 0.9));

  // 비명 지르는 입: 어두운 입속 + 혀 + 입술 + 위·아래 이빨
  up.add(C(dome(0.1, 10, 6), 0x1c0202), mouthM, h(0, 1.5, 0.2, 0, 0, 0, 1.15, 1.05, 0.45));
  up.add(C(dome(0.05, 8, 5), 0x3a0707), tongueM, h(0, 1.43, 0.215, 0, 0, 0, 1.3, 0.45, 0.8));
  up.add(C(new THREE.TorusGeometry(0.105, 0.024, 5, 14), 0x1a0605), lipM, h(0, 1.5, 0.222, 0, 0, 0, 1.15, 1.05, 1));
  // 이빨: 길이·기울기가 제각각인 쪼개진 나무 조각
  const tw = [0.9, 1.25, 0.8, 1.1, 1.35, 0.85], tr = [0.15, -0.1, 0.22, -0.18, 0.08, -0.25];
  for (let i = 0; i < 6; i++) { const x = -0.075 + i * 0.03, ht = 0.038 * tw[i]; up.add(C(new THREE.BoxGeometry(0.024, ht, 0.02), 0x8a7a50), teethM, h(x, 1.597 - ht / 2, 0.238 - x * x * 2.5, 0, 0, tr[i])); }
  for (let i = 0; i < 5; i++) { const x = -0.06 + i * 0.03, ht = 0.032 * tw[5 - i]; up.add(C(new THREE.BoxGeometry(0.024, ht, 0.02), 0x8a7a50), teethM, h(x, 1.409 + ht / 2, 0.236 - x * x * 2.5, 0, 0, tr[i + 1])); }

  // 팔: 어깨를 축으로 따로 움직이는 두 팔(걸을 때 앞뒤로 흔든다). +x 팔은 나무 방망이를 쥐고, -x 팔은 빈손.
  // 팔 좌표: 어깨가 원점, 아래(-y)로 늘어진다. 위팔·아래팔·손이 저마다 제 뼈를 따라간다.
  const batM = limbM; // 방망이도 팔과 같은 그을린 나무 재질(쥔 손과 한 메시로 그린다). 손때 묻은 낡은 방망이
  for (const s of [1, -1]) {
    const at = rig.rest.get(rig.arm[s]), P = V(...at), upper = on(rig.arm[s], P), fore = on(rig.fore[s], P), hand = on(rig.hand[s], P), A = (geo, mat, m) => hand.add(geo, mat, m);
    const cap = (a, b, r, seg = 6, c = 2, m = hand) => { const { len, matrix } = limbMatrix(a, b); m.add(new THREE.CapsuleGeometry(r, len, c, seg), limbM, matrix); };
    const sh = V(0, 0, 0), el = V(s * 0.04, -0.32, 0.02), wr = V(s * 0.03, -0.6, 0.07);
    cap(sh, el, 0.04, 6, 1, upper); cap(el, wr, 0.035, 6, 1, fore); upper.add(sphere(0.046, 6, 4), limbM, M(el.x, el.y, el.z));
    const mid = sh.clone().lerp(el, 0.55), tw = limbMatrix(mid, mid.clone().add(V(s * 0.06, -0.02, -0.05)));
    upper.add(new THREE.ConeGeometry(0.014, tw.len, 5, 1), limbM, tw.matrix);                        // 팔에 부러진 잔가지
    if (s === 1) { // 방망이 쥔 주먹
      const gm = on(rig.hand[s], V(...rig.rest.get(rig.hand[s])));   // 쥔 손 + 방망이: 손 뼈(쥔 자리)를 원점으로 적는다
      { // 손잡이를 감아쥔 손(grip 기준이라 방망이와 함께 움직인다): 손등은 바깥(+x), 네 손가락은 손잡이를 앞으로 감아 반대편까지 돌아오고 엄지는 반대 방향으로 검지 위를 덮는다
        const hm = gm, H = (geo, m) => hm.add(geo, limbM, m);
        const hcap = (a, b, r) => { const { len, matrix } = limbMatrix(a, b); H(new THREE.CapsuleGeometry(r, len, 1, 4), matrix); };
        const rAt = (y) => 0.03 + 0.05 * (0.06 - y) / 1.12;                                   // 그 높이의 손잡이 반지름
        const around = (y, deg, out) => { const t = deg * Math.PI / 180, R = rAt(y) + out; return V(R * Math.cos(t), y, R * Math.sin(t)); };
        H(sphere(0.05, 7, 5), M(0.05, -0.035, -0.005, 0, 0, 0, 0.55, 1.25, 0.95));            // 손바닥·손등 덩어리
        H(sphere(0.04, 6, 4), M(0.03, 0.03, 0, 0, 0, 0, 0.8, 0.8, 0.8));                     // 손목과 이어지는 부분
        [0.012, -0.018, -0.047, -0.074].forEach((y, i) => {                                    // 검지(위)~새끼(아래)
          const r = [0.0145, 0.015, 0.0145, 0.013][i], o = r * 0.9, end = [255, 265, 262, 250][i];
          const pts = [20, 95, 175, end].map((d) => around(y, d, o));                         // 너클 → 첫마디 → 가운데마디 → 끝마디
          H(sphere(r * 1.25, 5, 3), M(pts[0].x, pts[0].y, pts[0].z));                           // 너클
          for (let k = 0; k < 3; k++) hcap(pts[k], pts[k + 1], r * (1 - k * 0.1));   // 마디 사이 관절은 캡슐의 둥근 끝이 겹쳐 만든다
        });
        const tp = [V(0.055, 0.0, -0.045), around(0.03, -85, 0.016), around(0.03, -150, 0.015)];   // 엄지: 손바닥 뒤쪽에서 반대로 감아 검지 위를 누른다
        hcap(tp[0], tp[1], 0.017); hcap(tp[1], tp[2], 0.015);
      }
      const bm = gm;                                                                   // 방망이: 손잡이(위)→굵은 끝(아래)
      bm.add(new THREE.CylinderGeometry(0.03, 0.08, 1.12, 8, 1), batM, M(0, -0.5, 0));
      bm.add(new THREE.CylinderGeometry(0.044, 0.044, 0.025, 8), batM, M(0, 0.07, 0));          // 손잡이 끝 마개
      bm.add(sphere(0.08, 8, 4), batM, M(0, -1.06, 0, 0, 0, 0, 1, 0.45, 1));                       // 둥근 끝
    } else { // 빈손: 축 늘어진 손가락
      const palm = V(wr.x, wr.y - 0.07, wr.z + 0.01);
      A(sphere(0.07, 7, 5), limbM, M(palm.x, palm.y, palm.z, 0, 0, 0, 0.45, 1.15, 1));
      // 손가락: 마디 세 개(첫마디·가운데마디·끝마디)가 관절마다 손바닥 쪽으로 조금씩 더 굽는다. 관절은 옹이처럼 불룩하다
      const curlDir = V(-s, 0, 0);   // 손바닥이 향하는 쪽(몸 안쪽)으로 굽는다
      const finger = (base, dir, lens, r0, bends) => {
        let p = base, d = dir.clone().normalize(), r = r0;
        lens.forEach((len, k) => {
          d = d.clone().add(curlDir.clone().multiplyScalar(Math.tan(bends[k]))).normalize();
          const q = p.clone().add(d.clone().multiplyScalar(len));
          cap(p, q, r, 4, 1);
          p = q; r *= 0.84;
        });
        const nail = limbMatrix(p, p.clone().add(d.multiplyScalar(0.018))); A(new THREE.ConeGeometry(r * 0.9, nail.len, 5, 1), limbM, nail.matrix); // 끝은 짧은 나무 손톱
      };
      [[-0.26, 0.9], [-0.08, 1.0], [0.1, 0.97], [0.28, 0.8]].forEach(([th, k], i) => {   // 검지~새끼: 가운데 손가락이 가장 길다
        const base = V(palm.x, palm.y - 0.065, palm.z - 0.036 + i * 0.024);
        A(sphere(0.018, 5, 3), limbM, M(base.x, base.y, base.z));                               // 손등 관절(너클)
        finger(base, V(-s * 0.1, -1, th), [0.05 * k, 0.038 * k, 0.03 * k], 0.016, [0.12, 0.32, 0.38]);
      });
      finger(V(palm.x - s * 0.01, palm.y - 0.02, palm.z + 0.05), V(-s * 0.25, -0.55, 1), [0.045, 0.036], 0.018, [0.1, 0.35]);   // 엄지: 두 마디, 옆으로 벌어졌다가 손바닥 쪽으로 굽는다
    }
  }

  // 다리 (가늘고 무릎이 살짝 굽음) + 발
  for (const s of [-1, 1]) {
    const hip = V(s * 0.12, 1.0, 0), knee = V(s * 0.15, 0.55, 0.07), ank = V(s * 0.13, 0.09, 0);
    const thigh = on(rig.thigh[s]), shin = on(rig.shin[s]), foot = on(rig.foot[s]);
    for (const [m, a, b, r] of [[thigh, hip, knee, 0.05], [shin, knee, ank, 0.042]]) along(m, (len) => { const g = new THREE.CylinderGeometry(r, r, len, 5, 1, true), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, (1 + uv.getY(i)) / 3); return g; }, limbM, a, b);   // 나뭇결은 캡슐 몸통과 같게(v 1/3~2/3). 양 끝은 몸통·무릎·복사뼈 속에 묻혀 뚜껑이 필요 없다
    shin.add(sphere(0.051, 6, 4), limbM, M(knee.x, knee.y, knee.z));
    const mid = knee.clone().lerp(ank, 0.4); twig(shin, mid, mid.clone().add(V(s * 0.07, 0.03, 0.02)), 0.016); // 정강이 잔가지
    foot.add(sphere(0.046, 6, 4), limbM, M(s * 0.132, 0.088, 0.004, 0.3, 0.5, 0, 1.08, 0.95, 1.15));   // 불거진 복사뼈
    for (const ray of FOOT_RAYS) root(foot, ray.map(([x, y, z, r]) => [s * (0.13 + x), y, z, r]));   // 뿌리처럼 갈라진 발가락이 마디에서 솟았다가 발톱으로 바닥을 찍는다
  }

  face.build(head);
  { const limbs = new THREE.SkinnedMesh(mergeGeometries(wood), limbM); group.add(limbs); group.updateMatrixWorld(true); limbs.bind(new THREE.Skeleton(rig.bones)); limbs.frustumCulled = false; }   // 자세마다 차지하는 자리가 달라 화면 밖 판정을 끈다(괴물은 보일 때만 켠다)
  // 눈 주변 붉은 광채(가짜 빛 번짐)
  const glowTex = radial('rgba(255,255,255,1)', 'rgba(255,255,255,0)');
  for (const s of [-1, 1]) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff1000, opacity: 0.75, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sp.position.set(s * 0.105, 1.855 - HIP, 0.26); sp.scale.set(0.34, 0.26, 1); head.add(sp);
  }
  // 바닥 그림자(가짜): 실시간 그림자 대신 반투명 원판
  const shadowM = new THREE.MeshBasicMaterial({ map: radial('rgba(0,0,0,0.75)', 'rgba(0,0,0,0)'), transparent: true, depthWrite: false }), shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), shadowM);
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.012; group.add(shadow);
  // CCTV(적외선 카메라) 시점: 어두운 몸통에도 윤곽이 보이도록 몸을 살짝 밝힌다. 굴곡은 보조광(setKey)이 드러낸다
  const glows = head.children.filter((c) => c.isSprite);
  const setIR = (on) => {
    bodyM.emissive.setHex(on ? 0x382a20 : 0x1e0803); limbM.emissive.setHex(on ? 0x3a2c20 : 0x160502); lipM.emissive.setHex(on ? 0x140d0a : 0x0d0201);
    for (const g of glows) g.scale.set(on ? 0.4 : 0.34, on ? 0.3 : 0.26, 1); setGlow(on ? 0.4 : 0.75);
  };
  let glowK = 0.75, shade = 1; const dim = () => { for (const g of glows) g.material.opacity = glowK * shade; };
  const setGlow = (k) => { glowK = k; dim(); };   // 코앞에서는 눈 광채가 얼굴을 덮지 않게 줄인다
  const setShade = (k) => { shade = key.uShade.value = shadowM.opacity = k; glowM.color.setScalar(k); dim(); };
  return { group, rig, setIR, setKey, setGlow, setShade };
}
