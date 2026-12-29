// 구운 빛(라이트맵): 움직이지 않는 면에 드는 형광등·모니터·비상구 표지·달빛의 부드러운 그림자와 벽에서 되튄 빛을 미리 계산해 텍스처 두 장에 담는다.
// 실시간 그림자도 후처리 패스도 아니다. 전원이 꺼진 첫 화면 뒤에서 여러 프레임에 나눠 한 번 굽고, 괴물이 가구를 옮겼을 때만 사무실 쪽을 다시 굽는다.
// 그 밖의 프레임에 드는 비용은 픽셀마다 텍스처를 두 번 읽는 것이 전부다.
//
// 칸(chart): 면(사각형 또는 삼각형) 하나 = 텍스처의 네모 한 칸. 정점 속성 lm이 그 칸을 가리킨다.
// 담는 값      R            G        B            A
//   b0 사무실  형광등 보임   반사광    모니터 빛     왼쪽 문 붉은 빛 보임
//   b1 사무실  오른쪽 붉은 빛 비상구 빛  달빛          -
//   b0 복도    복도등 보임   반사광    카메라 적외선  문에서 드는 붉은 빛 보임
//   b1 복도    먼 등 빛      -        -             -
import * as THREE from 'three';

const V3 = THREE.Vector3;
// 고르게 퍼진 가짜 난수(할톤 수열): 표본이 적어도 얼룩이 덜하다
export const halton = (i, b) => { let f = 1, r = 0; for (i++; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };

export function createBaker(renderer, { size = 2048, texel = 42, cube = 384 } = {}) {
  const color = () => new THREE.Color(0, 0, 0);
  // 재질이 함께 읽는 값. uR·uH: 구운 빛의 색과 세기(사무실·복도), uSel: 붉은 등이 쓸 그림자(왼쪽 문, 오른쪽 문, 그림자 없음)
  const U = { tB0: { value: null }, tB1: { value: null }, uSplit: { value: 2 }, uOn: { value: 0 }, uHallView: { value: 0 }, uSel: { value: new V3(0, 0, 1) }, uAmb: { value: 12 },
    uR: { value: [color(), color(), color(), color()] }, uH: { value: [color(), color(), color(), color()] } };
  const recv = [], cast = [], lights = [], queue = [];
  let height = 0, split = 0, chartMesh = null, main = null, temp = null, casters = null, busy = false, again = false, vpls = null;

  // ── 칸 나누기: 연달아 나오는 두 삼각형이 변을 나눠 가지면 사각형 한 칸 (three의 상자·평면·원통·구는 모두 이 순서다)
  function chartsOf(geo) {
    const p = geo.attributes.position.array, n = p.length / 3, out = [];
    const len = (a, b) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);
    for (let i = 0; i < n;) {
      const quad = i + 5 < n && len(i + 3, i + 1) < 1e-5 && len(i + 5, i + 2) < 1e-5;
      out.push({ i, quad, w: quad ? Math.max(len(i, i + 2), len(i + 1, i + 4)) : len(i, i + 2), h: quad ? Math.max(len(i, i + 1), len(i + 2, i + 4)) : len(i, i + 1) });
      i += quad ? 6 : 3;
    }
    return out;
  }
  // 빛을 받는 메시(정점이 풀린 지오메트리). k: 해상도 배율
  // as: 굽는 동안만 쓰는 모양(정점 순서는 같다). 여닫히는 문짝처럼 면마다 빛을 재는 자세가 다를 때
  // still: 등록할 때의 자리(닫힌 문)에서 빛을 잰다. 없으면 구울 때의 자리(옮겨진 의자)에서 잰다
  function receive(mesh, { hall = false, k = 1, as = mesh.geometry, still = false } = {}) { if (still) mesh.updateWorldMatrix(true, false); recv.push({ mesh, hall, k, as, at: still ? mesh.matrixWorld.clone() : mesh.matrixWorld, ch: chartsOf(mesh.geometry) }); }
  // 그림자를 드리우는 메시. 그릴 때 뺀 뒷면까지 있는 원본(userData.full)을 쓴다. albedo: 되튀는 빛의 비율
  function occlude(mesh, { hall = false, albedo = 0.3 } = {}) { cast.push({ mesh, hall, albedo }); }

  const dim = (m, k) => Math.max(1, Math.min(1024, Math.round(m * (m > 1 ? 1 : m > 0.25 ? 1.3 : 1.9) * texel * k)));   // 작은 물건일수록 촘촘하게
  function pack() {
    let y = 2;   // 맨 아래 두 줄은 움직이는 물체(문·괴물)가 읽는 '방 가운데 밝기'
    for (const hall of [false, true]) {
      const cs = recv.filter((r) => r.hall === hall).flatMap((r) => { for (const c of r.ch) { c.W = dim(c.w, r.k); c.H = dim(c.h, r.k); } return r.ch; }).sort((a, b) => b.H - a.H || b.W - a.W);
      let x = 0, row = 0;
      for (const c of cs) { if (x + c.W > size) { y += row; x = 0; row = 0; } c.x = x; c.y = y; x += c.W; row = Math.max(row, c.H); }
      y += row; if (!hall) split = y;
    }
    height = Math.ceil(y / 4) * 4;
    for (const r of recv) {
      const lm = new Float32Array(r.mesh.geometry.attributes.position.count * 2);
      for (const c of r.ch) {
        const put = (v, a, b) => { lm[(c.i + v) * 2] = (c.x + 0.5 + a * (c.W - 1)) / size; lm[(c.i + v) * 2 + 1] = (c.y + 0.5 + b * (c.H - 1)) / height; };
        put(0, 0, 0); put(1, 0, 1); put(2, 1, 0); if (c.quad) { put(3, 0, 1); put(4, 1, 1); put(5, 1, 0); }
      }
      r.mesh.geometry.setAttribute('lm', new THREE.BufferAttribute(lm, 2));
    }
    U.uSplit.value = split / height;
  }
  // 바닥·벽에 붙은 얇은 자국(발자국·서류·달력)은 그 바닥·벽의 칸을 함께 쓴다: 메시의 면 가운데 법선이 같은 가장 큰 칸을 찾아 그 위에 투영한다
  function project(geo, base) {
    const p = geo.attributes.position, lm = new Float32Array(p.count * 2), P = new V3();
    for (let i = 0; i < p.count; i++) { P.fromBufferAttribute(p, i); const c = base(P), q = c && c.plane; if (!q) continue;
      const cl = (v) => Math.min(1, Math.max(0, v)), a = cl(P.clone().sub(q.o).dot(q.u) / q.uu), b = cl(P.sub(q.o).dot(q.v) / q.vv);
      lm[i * 2] = (c.x + 0.5 + a * (c.W - 1)) / size; lm[i * 2 + 1] = (c.y + 0.5 + b * (c.H - 1)) / height; }
    geo.setAttribute('lm', new THREE.BufferAttribute(lm, 2)); return geo;
  }
  // 어떤 메시에서 조건(가운데 점, 법선)에 맞는 가장 큰 칸
  function chartOf(mesh, test) {
    const r = recv.find((q) => q.mesh === mesh); let best = null; if (!r) return null;
    const pos = mesh.geometry.attributes.position, nor = mesh.geometry.attributes.normal, at = (i) => new V3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    for (const c of r.ch) { if (!c.quad || best && best.w * best.h >= c.w * c.h) continue; const o = at(c.i), u = at(c.i + 2).sub(o), v = at(c.i + 1).sub(o), mid = o.clone().addScaledVector(u, 0.5).addScaledVector(v, 0.5);
      if (test(mid, new V3().fromBufferAttribute(nor, c.i))) { c.plane = { o, u, v, uu: u.lengthSq(), vv: v.lengthSq() }; best = c; } }
    return best;
  }

  // ── 굽기용 메시: 칸마다 사각형 하나. 텍셀 가운데가 면의 가장자리와 딱 맞게 반 텍셀 넓혀 그린다
  function buildCharts() {
    const all = [false, true].flatMap((hall) => recv.filter((r) => r.hall === hall).flatMap((r) => { r.mesh.updateWorldMatrix(true, false); return r.ch.map((c) => [c, r, hall]); }));
    const n = all.length + 1, pos = new Float32Array(n * 12), nor = new Float32Array(n * 12), clip = new Float32Array(n * 8), idx = new Uint32Array(n * 6);
    const P = [0, 1, 2, 3].map(() => new V3()), N = [0, 1, 2, 3].map(() => new V3()), a = new V3(), b = new V3();
    let room = 0;
    const quad = (k, x, y, W, H, w, h) => {
      const lo = (n) => (n > 1 ? -0.5 / (n - 1) : 0.5), hi = (n) => (n > 1 ? 1 + 0.5 / (n - 1) : 0.5), eu = Math.min(0.3, 0.012 / Math.max(w, 1e-4)), ev = Math.min(0.3, 0.012 / Math.max(h, 1e-4));   // 모서리에서 1.2cm 안쪽을 재어 옆 물체에 파묻힌 가장자리가 까맣게 번지지 않게
      [[0, 0], [0, 1], [1, 1], [1, 0]].forEach(([cu, cv], j) => {
        const u = eu + (cu ? hi(W) : lo(W)) * (1 - 2 * eu), v = ev + (cv ? hi(H) : lo(H)) * (1 - 2 * ev), o = k * 4 + j;
        const mix = (Q, out) => out.set(0, 0, 0).addScaledVector(Q[0], (1 - u) * (1 - v)).addScaledVector(Q[1], (1 - u) * v).addScaledVector(Q[2], u * v).addScaledVector(Q[3], u * (1 - v));
        mix(P, a).toArray(pos, o * 3); mix(N, b).normalize().toArray(nor, o * 3);
        clip[o * 2] = (x + cu * W) / size * 2 - 1; clip[o * 2 + 1] = (y + cv * H) / height * 2 - 1;
      });
      idx.set([k * 4, k * 4 + 1, k * 4 + 3, k * 4 + 1, k * 4 + 2, k * 4 + 3], k * 6);
    };
    for (let j = 0; j < 4; j++) { P[j].set((j > 1 ? 1 : -1) * 0.4, 1.1, -1.6 + (j % 3 ? 0.4 : -0.4)); N[j].set(0, 0.7, 0.7); }
    quad(0, 0, 0, size, 2, 1, 1); room = 6;
    all.forEach(([c, { at: w, as: g }, hall], k) => {
      const get = (j, v) => { P[j].fromBufferAttribute(g.attributes.position, c.i + v).applyMatrix4(w); N[j].fromBufferAttribute(g.attributes.normal, c.i + v).transformDirection(w); };
      get(0, 0); get(1, 1); get(3, 2);
      if (c.quad) get(2, 4); else { P[2].copy(P[1]).add(P[3]).sub(P[0]); N[2].copy(N[1]).add(N[3]).sub(N[0]); }
      quad(k + 1, c.x, c.y, c.W, c.H, c.w, c.h); if (!hall) room += 6;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('nor', new THREE.BufferAttribute(nor, 3)); g.setAttribute('clip', new THREE.BufferAttribute(clip, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.userData.room = room; return g;
  }
  // 그림자를 드리우는 삼각형을 월드 좌표 하나로 모은다
  function buildCasters() {
    const out = {};
    for (const hall of [false, true]) {
      const parts = cast.filter((c) => c.hall === hall).map((c) => { c.mesh.updateWorldMatrix(true, false); const g = (c.mesh.userData.full || c.mesh.geometry), src = g.index ? g.toNonIndexed() : g, p = src.attributes.position.clone(); p.applyMatrix4(c.mesh.matrixWorld); return [p.array, c.albedo]; });
      const n = parts.reduce((s, q) => s + q[0].length, 0), pos = new Float32Array(n), alb = new Float32Array(n / 9); let o = 0;
      for (const [p, al] of parts) { pos.set(p, o); alb.fill(al, o / 9, (o + p.length) / 9); o += p.length; }
      out[hall ? 'hall' : 'room'] = { pos, alb };
    }
    return out;
  }

  // ── 굽기 셰이더: 표본 광원에서 본 거리(정육면체 또는 한 방향)를 찍고, 칸마다 보이는지·얼마나 받는지를 더한다
  const depthM = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uL: { value: new V3() } },
    vertexShader: 'varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uL; varying vec3 vW; void main(){ gl_FragColor = vec4(distance(vW, uL)); }' });
  const cubeRT = new THREE.WebGLCubeRenderTarget(cube, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
  const spotRT = new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const cubeCam = new THREE.CubeCamera(0.02, 40, cubeRT), spotCam = new THREE.PerspectiveCamera(20, 1, 0.5, 60), VP = new THREE.Matrix4();
  const sumM = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { tC: { value: cubeRT.texture }, tS: { value: spotRT.texture }, uVP: { value: VP }, uL: { value: new V3() }, uN: { value: new V3() }, uMask: { value: new THREE.Vector4() }, uMode: { value: 0 }, uSpot: { value: 0 }, uPow: { value: 2 }, uUp: { value: 1 }, uRes: { value: cube } },
    vertexShader: 'attribute vec2 clip; attribute vec3 nor; varying vec3 vP, vN; void main(){ vP = position; vN = nor; gl_Position = vec4(clip, 0.0, 1.0); }',
    fragmentShader: `uniform samplerCube tC; uniform sampler2D tS; uniform mat4 uVP; uniform vec3 uL, uN; uniform vec4 uMask; uniform float uMode, uSpot, uPow, uRes, uUp; varying vec3 vP, vN;
      void main(){
        vec3 N = normalize(vN), P = vP + N * 0.012, D = P - uL; float d = length(D), nl = max(dot(N, -D) / d, 0.0), z;
        if (uSpot > 0.5) { vec4 c = uVP * vec4(P, 1.0); vec2 q = c.xy / c.w; z = c.w < 0.0 || max(abs(q.x), abs(q.y)) > 1.0 ? 0.0 : texture2D(tS, q * 0.5 + 0.5).r; }
        else z = textureCube(tC, D).r;
        float bias = 0.012 + d * (uSpot > 0.5 ? 0.0006 : 1.3 / uRes) / max(nl, 0.12);              // 비스듬한 면일수록 거리 오차가 크다
        float k = smoothstep(-bias - 0.02, -bias, z - d);
        k *= mix(uUp, 1.0, smoothstep(0.3, -0.08, D.y / d));                                        // 등갓: 위쪽으로는 uUp만큼만 샌다
        if (uMode > 0.5) k *= nl / pow(max(d, 0.3), uPow);                                           // 1: 점광원이 주는 밝기
        if (uMode > 1.5) k *= max(dot(uN, D) / d, 0.0);                                             // 2: 빛나는 면(모니터·되튄 빛)
        gl_FragColor = uMask * k;
      }` });
  const depthScene = new THREE.Scene(), sumScene = new THREE.Scene(), flatCam = new THREE.Camera(); depthScene.background = new THREE.Color(900, 900, 900);
  const casterMesh = {};
  for (const k of ['room', 'hall']) { casterMesh[k] = new THREE.Mesh(new THREE.BufferGeometry(), depthM); casterMesh[k].frustumCulled = false; depthScene.add(casterMesh[k]); }

  // ── 되튄 빛: 등에서 빛 알갱이를 쏘아 맞은 자리를 작은 광원으로 삼는다(한 번 더 튄 것은 3분의 1만 추려 3배로)
  function photons({ pos, alb }, from, n, seed = 0) {
    const m = pos.length / 9, e = new Float32Array(m * 6), out = [];
    for (let i = 0; i < m; i++) for (let k = 0; k < 3; k++) { e[i * 6 + k] = pos[i * 9 + 3 + k] - pos[i * 9 + k]; e[i * 6 + 3 + k] = pos[i * 9 + 6 + k] - pos[i * 9 + k]; }
    const hit = (o, d) => {
      let best = 1e9, id = -1;
      for (let i = 0; i < m; i++) {
        const a = i * 6, q = i * 9, e1x = e[a], e1y = e[a + 1], e1z = e[a + 2], e2x = e[a + 3], e2y = e[a + 4], e2z = e[a + 5];
        const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-9) continue;
        const inv = 1 / det, tx = o.x - pos[q], ty = o.y - pos[q + 1], tz = o.z - pos[q + 2], u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (d.x * qx + d.y * qy + d.z * qz) * inv; if (v < 0 || u + v > 1) continue;
        const t = (e2x * qx + e2y * qy + e2z * qz) * inv; if (t > 0.02 && t < best) { best = t; id = i; }
      }
      if (id < 0) return null;
      const a = id * 6, nn = new V3(e[a], e[a + 1], e[a + 2]).cross(new V3(e[a + 3], e[a + 4], e[a + 5])).normalize(); if (nn.dot(d) > 0) nn.negate();
      return { L: o.clone().addScaledVector(d, best).addScaledVector(nn, 0.03), N: nn, albedo: alb[id] };
    };
    for (let i = 0; i < n; i++) {
      const y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), th = i * 2.399963 + seed, h = hit(from(i), new V3(Math.cos(th) * r, y, Math.sin(th) * r)); if (!h) continue;
      const w = 4 * h.albedo / n; out.push({ L: h.L, N: h.N, w });
      if (i % 3) continue;
      const a = halton(i, 2) * 6.2832, s = Math.sqrt(halton(i, 3)), t1 = new V3(Math.abs(h.N.y) > 0.9 ? 1 : 0, Math.abs(h.N.y) > 0.9 ? 0 : 1, 0).cross(h.N).normalize(), t2 = h.N.clone().cross(t1);
      const g = hit(h.L, t1.multiplyScalar(Math.cos(a) * s).addScaledVector(t2, Math.sin(a) * s).addScaledVector(h.N, Math.sqrt(1 - s * s)).normalize()); if (g) out.push({ L: g.L, N: g.N, w: w * 3 * g.albedo });
    }
    return out;
  }

  // 광원 등록. at(i) = 표본 자리(또는 { L, N }), to = [텍스처, 칸], part = 'room' | 'hall' | 'both'(문으로 새는 빛)
  // up = 등보다 위쪽이 받는 비율(갓) · mode 0 보임만(움직이는 등이 나중에 곱한다) · 1 점광원 · 2 빛나는 면. aim = 한 방향 빛이 향하는 곳, fov, gi = 되튐 알갱이 수
  function light(o) { lights.push({ n: 16, part: 'room', mode: 0, pow: 2, power: 1, ...o }); }

  function plan(part) {
    queue.length = 0; const both = part === 'all';
    casters = buildCasters();
    for (const k of ['room', 'hall']) { casterMesh[k].geometry.dispose(); casterMesh[k].geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(casters[k].pos, 3)); }
    if (chartMesh) { sumScene.remove(chartMesh); chartMesh.geometry.dispose(); }
    chartMesh = new THREE.Mesh(buildCharts(), sumM); chartMesh.frustumCulled = false; sumScene.add(chartMesh);
    vpls ??= new Map();
    for (const l of lights) {
      if (!both && l.part === 'hall') continue;
      for (let i = 0; i < l.n; i++) { const s = l.at(i, l.n), L = s.L || s; queue.push({ ...l, L, N: s.N, w: l.power / l.n }); }
      if (l.gi) { if (both || !vpls.has(l)) vpls.set(l, photons(casters[l.part], (i) => { const s = l.at(i % l.n, l.n); return s.L || s; }, l.gi)); for (const v of vpls.get(l)) queue.push({ part: l.part, mode: 2, pow: 2, to: [0, 1], L: v.L, N: v.N, w: v.w }); }
    }
  }
  const target = () => { const o = () => new THREE.WebGLRenderTarget(size, height, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }); return [o(), o()]; };
  const wipe = (rts) => { const c = renderer.getClearColor(new THREE.Color()), a = renderer.getClearAlpha(); renderer.setClearColor(0, 0); for (const r of rts) { renderer.setRenderTarget(r); renderer.clear(true, false, false); } renderer.setClearColor(c, a); };
  const guard = (fn) => { const rt = renderer.getRenderTarget(), ac = renderer.autoClear; fn(); renderer.setRenderTarget(rt); renderer.autoClear = ac; };

  // 반정밀도 실수 텍스처에 그릴 수 없는 기기에서는 굽지 않는다(uOn = 0: 그림자 없이 등만 비춘다)
  const able = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  function start(part = 'all') {
    if (!able) return;
    if (busy) { again = true; return; }
    busy = true;
    guard(() => { if (part === 'all') { main = target(); wipe(main); U.tB0.value = main[0].texture; U.tB1.value = main[1].texture; } else { temp = target(); wipe(temp); } plan(part); });
  }
  // 그래픽 컨텍스트를 잃었다가 되찾으면(휴대폰에서 앱을 오갈 때) 구운 텍스처가 비므로 처음부터 다시 굽는다
  function restart() { queue.length = 0; busy = again = false; temp = main = null; U.uOn.value = 0; start('all'); }
  function one(j, rts) {
    const s = sumM.uniforms;
    casterMesh.room.visible = j.part !== 'hall'; casterMesh.hall.visible = j.part !== 'room';
    depthM.uniforms.uL.value.copy(j.L); renderer.autoClear = true;
    if (j.aim) { spotCam.fov = j.fov || 20; spotCam.updateProjectionMatrix(); spotCam.position.copy(j.L); spotCam.lookAt(j.aim); spotCam.updateMatrixWorld(); VP.multiplyMatrices(spotCam.projectionMatrix, spotCam.matrixWorldInverse); renderer.setRenderTarget(spotRT); renderer.render(depthScene, spotCam); }
    else { cubeCam.position.copy(j.L); cubeCam.updateMatrixWorld(); cubeCam.update(renderer, depthScene); }
    s.uSpot.value = j.aim ? 1 : 0; s.uMode.value = j.mode; s.uPow.value = j.pow; s.uUp.value = j.up ?? 1; s.uL.value.copy(j.L); if (j.N) s.uN.value.copy(j.N);
    s.uMask.value.set(0, 0, 0, 0).setComponent(j.to[1], j.w);
    const g = chartMesh.geometry, room = g.userData.room, all = g.index.count;
    if (j.part === 'hall') g.setDrawRange(room, all - room); else g.setDrawRange(0, j.part === 'both' ? all : room);
    renderer.autoClear = false; renderer.setRenderTarget(rts[j.to[0]]); renderer.render(sumScene, flatCam);
  }
  // 다 구운 사무실 쪽만 옮겨 담는다(복도 쪽은 그대로)
  const copyM = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D t; varying vec2 u; void main(){ gl_FragColor = texture2D(t, u); }' });
  const copyScene = new THREE.Scene(); copyScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copyM));
  function finish() {
    if (temp) { main.forEach((r, i) => { copyM.uniforms.t.value = temp[i].texture; r.scissorTest = true; r.scissor.set(0, 0, size, split); renderer.setRenderTarget(r); renderer.render(copyScene, flatCam); r.scissorTest = false; r.scissor.set(0, 0, size, height); }); for (const r of temp) r.dispose(); temp = null; }
    for (const k of ['room', 'hall']) casterMesh[k].geometry.dispose(); chartMesh.geometry.dispose();
    busy = false; if (again) { again = false; start('room'); }
  }
  // 프레임마다 표본 n개씩 굽는다
  function step(n = 10) {
    if (!busy) return false;
    guard(() => { const rts = temp || main; while (n-- > 0 && queue.length) one(queue.shift(), rts); if (!queue.length) finish(); });
    return true;
  }

  // ── 재질에 끼워 넣기: 움직이는 등(형광등·복도등)에는 보임을 곱하고, 나머지 빛은 그대로 더한다. lm이 없는 물체는 (0, 0) = 방 가운데 밝기를 읽는다
  function patch(m) {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 lm; varying vec2 vLm;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLm = lm;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D tB0, tB1; uniform float uSplit, uOn, uHallView, uAmb; uniform vec3 uSel, uR[4], uH[4]; varying vec2 vLm;`)
        .replace('#include <lights_fragment_begin>', `
        vec4 b0 = texture2D( tB0, vLm ), b1 = texture2D( tB1, vLm ); bool inHall = vLm.y > uSplit;
        vec2 bakeVis = mix( vec2( 1.0 ), inHall ? vec2( 0.0, mix( b0.a, b0.r, uHallView ) ) : vec2( b0.r, dot( vec3( b0.a, b1.r, 1.0 ), uSel ) ), uOn );
        vec3 bakeIrr = inHall ? uH[ 0 ] * b0.g + uH[ 1 ] * b0.b + uH[ 2 ] * b1.r : uR[ 0 ] * b0.g + uR[ 1 ] * b0.b + uR[ 2 ] * b1.g + uR[ 3 ] * b1.b;
        bakeIrr *= uOn * clamp( 1.0 + 2.2 * dot( normal - nonPerturbedNormal, ( viewMatrix * vec4( 0.3, 0.85, 0.43, 0.0 ) ).xyz ), 0.35, 1.8 );   // 요철: 구운 빛은 방향이 없으므로 위에서 비춘 것처럼 살짝 기울인다
        ` + THREE.ShaderChunk.lights_fragment_begin.replace('getPointLightInfo( pointLight, geometryPosition, directLight );', 'getPointLightInfo( pointLight, geometryPosition, directLight );\n directLight.color *= bakeVis[ i ];') + `
        irradiance = irradiance * mix( 1.0, clamp( b0.g * uAmb, 0.12, 1.0 ), uOn ) + bakeIrr;`);
    };
    m.customProgramCacheKey = () => 'bake'; return m;
  }

  return { U, receive, occlude, pack, light, start, restart, step, patch, project, chartOf, get busy() { return busy; }, get ready() { return !!main && !(busy && !temp); }, get left() { return queue.length; }, info: () => ({ size, height, split, charts: recv.reduce((n, r) => n + r.ch.length, 0), jobs: queue.length }), get maps() { return main; } };
}
