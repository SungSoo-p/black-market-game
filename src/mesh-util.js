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

// 두 점 사이를 잇는 캡슐(팔다리·손가락)
export function limbMatrix(a, b) {
  const dir = new THREE.Vector3().subVectors(b, a), len = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return { len, matrix: new THREE.Matrix4().compose(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)) };
}

// tag: 'room'(사무실 안 디테일) · 'core' · 'hall'(복도 디테일). 재질별로 room→core→hall 순서로 이어 붙이고
// mesh.userData.r = [room 끝, core 끝, 전체] (정점 수)를 남긴다. setDrawRange로 앞뒤 디테일을 Draw Call 추가 없이 끈다.
// 정점 색을 칠한다: 작은 부품 여러 재질을 vertexColors 재질 하나로 합쳐 Draw Call을 줄일 때 쓴다
export function tint(geo, hex) {
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo;
}

export class Merger {
  constructor() { this.parts = new Map(); this.tag = 'core'; }
  add(geo, mat, matrix) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    if (mat.vertexColors && !g.attributes.color) tint(g, 0xffffff);   // 정점 색 재질: 색이 없는 조각은 흰색(재질 색 그대로)
    if (!mat.vertexColors && g.attributes.color) g.deleteAttribute('color');
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push([g, this.tag]);
    return this;
  }
  build(parent) {
    const out = [], order = ['room', 'core', 'hall'];
    for (const [mat, list] of this.parts) {
      const sorted = order.flatMap((t) => list.filter((p) => p[1] === t).map((p) => p[0]));
      const cnt = (t) => list.filter((p) => p[1] === t).reduce((n, p) => n + p[0].attributes.position.count, 0);
      const m = new THREE.Mesh(mergeGeometries(sorted), mat);
      const r0 = cnt('room'), r1 = r0 + cnt('core');
      m.userData.r = [r0, r1, r1 + cnt('hall')];
      parent.add(m); out.push(m);
    }
    this.parts.clear();
    return out;
  }
}
