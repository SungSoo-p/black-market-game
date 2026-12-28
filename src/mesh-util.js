// 정적 지오메트리 합치기 도구. 같은 재질의 조각들을 한 메시로 합쳐 Draw Call을 줄인다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
// 위치·회전·배율 → 변환 행렬
export function M(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
}

// 상자: 면마다 실제 크기(m)에 맞춰 UV를 늘려 텍스처가 늘어나 보이지 않게 한다. tile = 텍스처 1장이 덮는 길이(m)
export function boxGeo(w, h, d, tile = 1) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (tile) {
    const uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; // +x -x +y -y +z -z
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) {
      const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0] / tile, uv.getY(k) * dims[f][1] / tile);
    }
  }
  return g;
}

// 축에 나란한 상자의 무늬를 월드 좌표에 맞춘다: 벽을 여러 조각으로 나눠도 벽지·판벽 무늬가 이어진다. tile = 텍스처 1장이 덮는 길이(m)
export function worldUV(g, tile = 1) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (Math.abs(n.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i)) / tile, (Math.abs(n.getY(i)) > 0.5 ? p.getZ(i) : p.getY(i)) / tile);
  return g;
}

// 어느 시점에서도 등을 돌린 삼각형을 뺀 지오메트리(정점이 풀린 것). see(a, 법선) = 그 삼각형을 볼 수 있는 시점이 있는지
export function cull(geo, see) {
  const p = geo.attributes.position, keep = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    n.subVectors(b, a).cross(_p.subVectors(c, a)); if (n.lengthSq() > 1e-14 && see(a, b, c, n.normalize())) keep.push(i);
  }
  const g = new THREE.BufferGeometry();
  for (const [k, at] of Object.entries(geo.attributes)) { const s = at.itemSize, out = new Float32Array(keep.length * 3 * s); keep.forEach((i, j) => out.set(at.array.subarray(i * s, (i + 3) * s), j * 3 * s)); g.setAttribute(k, new THREE.BufferAttribute(out, s)); }
  return g;
}

// 두 점 사이를 잇는 캡슐(팔다리·손가락)
export function limbMatrix(a, b) {
  const dir = new THREE.Vector3().subVectors(b, a), len = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return { len, matrix: new THREE.Matrix4().compose(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)) };
}

// 모서리를 깎은 상자(면 6 + 모서리 12 + 꼭짓점 8 = 삼각형 44개). 깎인 면의 법선을 양옆 면에 맞춰 둥글게 비친다: 모서리에 빛이 걸려 부피가 드러난다
export function bevelBox(w, h, d, r) {
  const H = [w / 2, h / 2, d / 2], pos = [], nor = [], uv = [], at = (i, v) => { const o = [0, 0, 0]; o[i] = v; return o; };
  const put = (vs) => { for (const [p, n, a] of vs) { pos.push(...p); nor.push(...n); uv.push(p[a ? 2 : 0], p[1]); } };
  const quad = (q) => { const [a, b, c, e] = q; put([a, b, e, b, c, e]); };
  const P3 = (i, a, j, b, k, c) => { const o = [0, 0, 0]; o[i] = a; o[j] = b; o[k] = c; return o; };
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
    const j = (i + 1) % 3, k = (i + 2) % 3, U = H[j] - r, V = H[k] - r, n = at(i, s), side = i === 0;   // 면: i축을 바라본다
    const v = (a, b) => [P3(i, s * H[i], j, a * s * U, k, b * V), n, side];
    quad([v(-1, 1), v(-1, -1), v(1, -1), v(1, 1)]);
    for (const q of [-1, 1]) {   // 모서리: i면(s쪽)과 j면(q쪽) 사이. k축을 따라간다
      const A = (b) => [P3(i, s * H[i], j, q * U, k, b * V), n, side], B = (b) => [P3(i, s * (H[i] - r), j, q * H[j], k, b * V), at(j, q), side], f = s * q;
      quad([A(f), A(-f), B(-f), B(f)]);
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {   // 꼭짓점
    const v = [[[x * H[0], y * (H[1] - r), z * (H[2] - r)], [x, 0, 0], false], [[x * (H[0] - r), y * H[1], z * (H[2] - r)], [0, y, 0], false], [[x * (H[0] - r), y * (H[1] - r), z * H[2]], [0, 0, z], false]];
    put(x * y * z > 0 ? v : [v[0], v[2], v[1]]);
  }
  const g = new THREE.BufferGeometry(); for (const [k, v, n] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); return g;
}

// 정점 색을 칠한다: 작은 부품 여러 재질을 vertexColors 재질 하나로 합쳐 Draw Call을 줄일 때 쓴다
export function tint(geo, hex) {
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo;
}

// tag: 'front'(사무실에서만 보이는 앞벽 소품) · 'core' · 'extra'(등기구처럼 그림자를 드리우지 않거나, 특정 화면에서만 보이는 것)
// 재질별로 front → core → extra 순서로 이어 붙이고 mesh.userData.r = [front 끝, core 끝, 전체](정점 수)를 남긴다.
// 화면마다 setDrawRange로 앞이나 뒤를 빼면 Draw Call을 늘리지 않고 안 보이는 것을 덜어 낸다.
const TAGS = ['front', 'core', 'extra'];
export class Merger {
  constructor() { this.parts = new Map(); this.tag = 'core'; }
  // 재질 대신 { of: 정점 색 재질, hex }를 주면 색만 칠해 그 재질에 합친다(작은 소품의 Draw Call을 하나로)
  add(geo, mat, matrix) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (mat.of) { if (!g.attributes.color) tint(g, mat.hex); mat = mat.of; }
    if (matrix) g.applyMatrix4(matrix);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    if (mat.vertexColors && !g.attributes.color) tint(g, 0xffffff);   // 정점 색 재질: 색이 없는 조각은 흰색(재질 색 그대로)
    if (!mat.vertexColors && g.attributes.color) g.deleteAttribute('color');
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push([g, this.tag]);
    return this;
  }
  // see: 보이는 면만 남기는 판정(cull) 하나, 또는 tag별 판정 { front, core, extra }. 원본은 userData.full에 남겨 그림자를 구울 때 쓴다(skip에 적은 tag는 빼고)
  build(parent, see, skip) {
    const out = [], count = (g) => (g ? g.attributes.position.count : 0), join = (a) => (a.length > 1 ? mergeGeometries(a) : a[0]);
    for (const [mat, list] of this.parts) {
      const all = TAGS.map((t) => join(list.filter((p) => p[1] === t).map((p) => p[0])));
      const shown = all.map((g, i) => (g && see && mat.side !== THREE.DoubleSide ? cull(g, see.call ? see : see[TAGS[i]]) : g)), n = shown.map(count);
      const m = new THREE.Mesh(join(shown.filter(count)) || shown.find((g) => g), mat);
      m.userData.r = [n[0], n[0] + n[1], n[0] + n[1] + n[2]];
      if (see) m.userData.full = join(all.filter((g, i) => g && TAGS[i] !== skip)) || null;
      parent.add(m); out.push(m);
    }
    this.parts.clear();
    return out;
  }
}
