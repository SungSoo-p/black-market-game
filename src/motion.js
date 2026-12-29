// 괴물의 움직임. 딛은 발은 바닥에 붙어 있고, 그 위로 몸이 지나가며, 허리에 무게가 실리고, 팔과 방망이가 뒤따라 흔들린다.
// 그림만 맡는다: 언제 어느 칸으로 가는지는 events.js가 정하고, 여기서는 이미 정해진 자리까지 걸어서 잇는다.
// 그래서 움직임은 늘 판정보다 늦게 시작한다. 먼저 움직이면 도착할 때를 미리 알려 주게 된다.
// DOM을 쓰지 않아 node로 시험한다(sim.test.mjs).
import * as THREE from 'three';
import { CFG } from './config.js';

const V3 = THREE.Vector3, PI = Math.PI;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, k) => a + (b - a) * k;
const sm = (v) => { v = clamp(v); return v * v * (3 - 2 * v); };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const hump = (t, a, b, c, d) => sm((t - a) / (b - a)) * (1 - sm((t - c) / (d - c)));   // a~b에 오르고 c~d에 내린다

// ── 자리 (괴물이 서는 곳)
export const LOCKER_X = 1.2, DOOR_X = { L: -3, R: 3 }, HOME_Z = 1.4;   // 사물함, 양쪽 문(복도)의 x, 사무실 시점의 z
// 복도의 단계별 z (1 복도 끝, 2 문 근처, 3 문 앞). real = 문구멍, tv = CCTV·작은 TV: 복도 끝은 당겨 알아볼 수 있게, 문 앞은 실제 자리가 카메라 바로 밑이라 조금 뒤로
export const HALL_Z = { real: [-17, -10, -4.7], tv: [-12.6, -8.9, -5.45] };
// 옆 철문 셋: 두 복도가 마주 보는 안쪽 벽에 있고, 괴물은 이 문을 열고 나와 이 문으로 돌아간다. office.js가 같은 값으로 벽을 뚫고 문짝을 단다
// wall 문이 있는 벽의 x(복도 가운데가 0), w·h 문 너비와 높이, open 활짝 연 각도, idle 평소 각도(가운데 문은 조금 열려 있다)
export const GATE = { z: [-7.3, -13.9, -17.72], wall: -0.55, w: 0.9, h: 2.1, open: 1.75, idle: [0, 0.14, 0] };
const DODGE = [[-15.2, 0.12], [-13.4, 0.06], [-11.3, -0.12], [-6.75, -0.1]];   // 손수레·조금 열린 문짝·떨어진 천장판·상자를 비켜 간다 [z, x]

// ── 뼈대. 모델 좌표(발밑이 원점, +z가 앞). s = +1 방망이 든 쪽, -1 빈손 쪽
export const HIP = 0.98;
const REST = { hip: [0.12, 1.0, 0], knee: [0.15, 0.55, 0.07], ankle: [0.13, 0.09, 0], shoulder: [0.27, 1.45, 0.02], elbow: [0.31, 1.13, 0.04] };
const HAND = { 1: [0.30, 0.80, 0.10], '-1': [0.30, 0.85, 0.09] };      // 방망이는 쥔 자리, 빈손은 손목
export function createRig() {
  const group = new THREE.Group(), bones = [], rest = new Map();
  const bone = (parent, [x, y, z]) => { const b = new THREE.Bone(), p = rest.get(parent) || [0, 0, 0]; b.position.set(x - p[0], y - p[1], z - p[2]); parent.add(b); bones.push(b); rest.set(b, [x, y, z]); return b; };
  const hips = bone(group, [0, HIP, 0]), head = bone(hips, [0, HIP, 0]), at = (k, s) => [s * REST[k][0], REST[k][1], REST[k][2]], rig = { group, hips, head, bones, rest, arm: {}, fore: {}, hand: {}, thigh: {}, shin: {}, foot: {} };
  for (const s of [1, -1]) {
    rig.arm[s] = bone(head, at('shoulder', s)); rig.fore[s] = bone(rig.arm[s], at('elbow', s)); rig.hand[s] = bone(rig.fore[s], [s * HAND[s][0], HAND[s][1], HAND[s][2]]);
    rig.thigh[s] = bone(hips, at('hip', s)); rig.shin[s] = bone(rig.thigh[s], at('knee', s)); rig.foot[s] = bone(rig.shin[s], at('ankle', s));
  }
  return rig;
}

// ── 이어 주는 도구
// [시각, 값]들을 속도가 끊기지 않게 잇는다(단조 3차 보간). 값이 꺾이는 곳에서는 멈췄다가 돌아선다
export const track = (ks) => {
  const n = ks.length, m = new Array(n).fill(0), d = (i) => (ks[i + 1][1] - ks[i][1]) / (ks[i + 1][0] - ks[i][0]);
  for (let i = 1; i < n - 1; i++) { const a = d(i - 1), b = d(i); m[i] = a * b <= 0 ? 0 : 2 * a * b / (a + b); }
  return (t) => {
    if (t <= ks[0][0]) return ks[0][1]; if (t >= ks[n - 1][0]) return ks[n - 1][1];
    let i = 0; while (t >= ks[i + 1][0]) i++;
    const [t0, v0] = ks[i], [t1, v1] = ks[i + 1], h = t1 - t0, x = (t - t0) / h, x2 = x * x, x3 = x2 * x;
    return v0 * (2 * x3 - 3 * x2 + 1) + m[i] * h * (x3 - 2 * x2 + x) + v1 * (3 * x2 - 2 * x3) + m[i + 1] * h * (x3 - x2);
  };
};
// 걷기 시작해 a초 동안 속도를 올리고, 고르게 가다가, b초 동안 멈춘다: T초에 거리 D. v0 = 이미 걷고 있던 속도
const ramp = (x) => x * x * x * (1 - x / 2);
const glide = (D, T, a, b, v0 = 0) => {
  const V = (D - v0 * a / 2) / (T - (a + b) / 2);
  return (t) => (t <= 0 ? 0 : t < a ? v0 * t + (V - v0) * a * ramp(t / a) : t < T - b ? (v0 + V) * a / 2 + V * (t - a) : t < T ? D - V * b * ramp((T - t) / b) : D);
};
// 용수철: 목표를 따라가며 관성이 남는다. f 빠르기(Hz), z 1이면 출렁임 없음. 프레임이 늘어져도 터지지 않는 식(음함수)
class Spring {
  constructor(x = 0) { this.x = x; this.v = 0; this.o = 0; this.ov = 0; this.hard = false; }
  to(goal, f, z, dt) { const w = 2 * PI * f, a = 1 + 2 * dt * z * w, b = dt * w * w, c = 1 / (a + dt * b), x = (a * this.x + dt * this.v + dt * b * goal) * c; this.v = (this.v + b * (goal - this.x)) * c; this.x = x; this.hard = false; return x; }
  // 정해진 시각에 맞아야 하는 동작(내려치기): 늦지 않게 목표를 그대로 따르고, 바뀌는 순간에 어긋난 만큼만 잠깐에 걸쳐 지운다
  lock(goal, dt) {
    if (!this.hard) { this.hard = true; this.o = this.x - goal; this.ov = this.v; }
    const w = 2 * PI * 2.6, c = 1 / (1 + 2 * dt * w + dt * dt * w * w), o = ((1 + 2 * dt * w) * this.o + dt * this.ov) * c; this.ov = (this.ov - dt * w * w * this.o) * c; this.o = o;
    const x = goal + o; this.v = dt > 0 ? (x - this.x) / dt : 0; return (this.x = x);
  }
}

// ── 복도 하나(왼쪽·오른쪽을 따로 둔다: 한쪽에서 물러나는 중에 반대쪽에 나타나도 가던 길을 마저 간다)
// 칸이 바뀌면 지금 서 있는 곳에서 새 자리까지 걸을 길을 정한다. 안 보이던 몸은 그 자리 뒤쪽의 옆 철문을 열고 나오고, 떠날 때도 뒤쪽 철문으로 들어간다.
// 시각은 게임 시각이라 거래 화면에 다녀와도, 멈췄다 켜도 이어진다. 길 안의 좌표는 옆 철문이 있는 벽이 -x인 복도(오른쪽) 기준이고 왼쪽 복도는 거울이다(m)
const MAPS = ['tv', 'real'], DEEP = -1.4, OPEN = 0.6, SHUT = 0.75;     // 문 너머에서 기다리는 x, 문을 여는 시간과 닫는 시간(초)
const inSwing = (x, z, k) => x > -1 && Math.hypot(x - GATE.wall, z - GATE.z[k] + GATE.w / 2) < 1.35;   // 몸이 문짝이 휩쓰는 자리나 문턱에 있다
export class Hall {
  constructor(side) { this.x = DOOR_X[side]; this.m = side === 'L' ? -1 : 1; this.reset(); }
  reset() { this.pos = -1; this.leg = null; this.#shut(); }
  #shut() { this.gates = { tv: [], real: [] }; }
  // pos: 이 복도에서 괴물이 있는 칸(0 = 없다, 떠났다). snap: 아무도 보고 있지 않다 → 걷는 과정도, 문이 여닫히는 것도 없이 그 자리로
  // by: 문 앞에 닿아야 하는 시간(초). 노크가 멈추기 전에 도착하게 한다
  move(pos, T, snap = false, by = 9) {
    if (this.pos < 0) snap = true;   // 새 판·이어하기: 이미 와 있는 것으로 본다
    else if (pos === this.pos) return;
    this.pos = pos; if (snap) this.#shut(); if (!pos && (snap || this.gone(T))) { this.leg = null; return; }
    this.leg = Object.fromEntries(MAPS.map((map) => [map, snap ? { stay: [0, HALL_Z[map][pos - 1]], pos, t0: -1e9, T: 0 } : pos ? this.#come(map, pos, T, by) : this.#leave(map, T)]));
  }
  // 잠긴 문: 문 앞까지 가서 문고리를 흔들어 보고 돌아선다
  repel(T) { const from = this.where(T); this.pos = 0; this.leg = from && Object.fromEntries(MAPS.map((map) => { const go = this.#come(map, 3, T, 9, from[map]); return [map, { ...this.#leave(map, T + go.T + 0.45, [0, HALL_Z[map][2], 0, 0, 0]), first: go }]; })); }
  where(T) { return this.leg && !this.gone(T) ? { tv: this.#here('tv', T), real: this.#here('real', T) } : null; }
  over(map, T) { const g = this.leg?.[map]; return !g || !!g.out && T > g.t0 + g.T; }   // 다 나갔다
  gone(T) { return this.over('tv', T) && this.over('real', T); }
  // 그 화면에서 문 앞에 닿기까지 남은 초
  left(map, T) { const g = this.leg?.[map], a = g && (g.first || g); return a && a.pos === 3 ? Math.max(0, a.t0 + a.T - T) : 0; }
  // 옆 철문 k의 문짝이 벌어진 각도. 지나가는 몸보다 먼저 열리고, 몸이 비켜나면 닫힌다
  door(map, k, T) {
    let g = this.gates[map][k]; while (g && T < g.t0) g = g.was; if (!g) return GATE.idle[k];
    return T < g.t2 ? lerp(g.a0, GATE.open, sm((T - g.t0) / (g.t1 - g.t0))) : lerp(GATE.open, GATE.idle[k], sm((T - g.t2) / SHUT));
  }
  #here(map, T) { const o = this.at(map, T), a = this.at(map, T - 0.02); return [(o.x - this.x) * this.m, o.z, o.yaw, (o.x - a.x) / 0.02 * this.m, (o.z - a.z) / 0.02, wrap(o.yaw - a.yaw) / 0.02]; }
  // 지금 지나고 있는 문(없으면 -1)과, z에서 뒤쪽으로 가장 가까운 문
  #passing(map, T, x, z) { return GATE.z.findIndex((d, k) => (x < -0.3 ? Math.abs(z - d) < GATE.w : inSwing(x, z, k) && this.door(map, k, T) > GATE.idle[k] + 0.3)); }
  #behind(z) { const k = GATE.z.findIndex((d) => d < z - 0.6); return k < 0 ? GATE.z.length - 1 : k; }
  #curve(pts) { const c = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new V3(this.x + this.m * x, 0, z)), false, 'centripetal'); c.arcLengthDivisions = 40 * (pts.length - 1); return c; }   // 구간마다 똑같이 나눠야 이음매에서 속도가 출렁이지 않는다
  #via(a, b) { const lo = Math.min(a, b) + 0.7, hi = Math.max(a, b) - 0.7, k = DODGE.filter(([z]) => z > lo && z < hi).map(([z, x]) => [x, z]); return a < b ? k : k.reverse(); }
  #come(map, pos, T, by, from) {
    const fresh = !from && this.over(map, T), z1 = HALL_Z[map][pos - 1], at = fresh ? [DEEP, GATE.z[this.#behind(z1)]] : from || this.#here(map, T), [x, z, yaw = 0, vx = 0, vz = 0, spin = 0] = at, k = this.#passing(map, T, x, z), d = GATE.z[k], inn = x < -0.3;
    const c = this.#curve([[x, z], ...(x < -0.8 ? [[-0.6, d]] : []), ...(inn ? [[-0.05, d + 0.04]] : []), ...this.#via(inn ? d + 0.1 : z, z1), [0, z1]]), len = c.getLength(), v = clamp(vz, 0, 4), e = c.getTangentAt(0), wait = fresh ? 0.25 : 0;
    const t = pos === 3 ? Math.min(clamp(0.35 + len / 3.4, 0.7, map === 'tv' ? 2.1 : 2.6), Math.max(0.6, by) - wait) : clamp(0.5 + len / 2.3, 1.3, 2.7);   // 문으로 덤벼들 때는 빠르게, 다가올 때는 성큼성큼
    return this.#swing(map, { c, len, k, run: glide(len, t, Math.min(0.4, t * 0.3), pos === 3 ? 0.4 : 0.55, v), t0: T, T: t + wait, wait, yaw, pos, fresh, drift: [vx - v * e.x * this.m, vz - v * e.z, spin] });
  }
  #leave(map, T, from) {
    const [x, z, yaw, vx, vz, spin = 0] = from || this.#here(map, T), near = this.#passing(map, T, x, z), k = near < 0 ? this.#behind(z) : near, d = GATE.z[k], far = z - d > 1.2;
    const c = this.#curve([[x, z], ...(far ? [...this.#via(z, d + 0.4), [0.03, d + 0.75]] : []), ...(x > -0.3 && z - d > 0.4 ? [[0.03, d + 0.06]] : []), ...(x > -0.45 ? [[-0.6, d]] : []), [DEEP, d]]), len = c.getLength(), t = clamp(0.4 + len / 2.4, 1, 3.1);
    const wait = 0.5;   // 방망이를 세워 들고, 돌아서고, 걷는다
    return this.#swing(map, { c, len, k, run: glide(len, t, 0.4, 0.3), t0: T, T: t + wait, wait, yaw, pos: 0, out: true, drift: [vx, vz, spin] });
  }
  // 이 길이 지나는 문의 시간표를 짠다: 몸이 문짝이 휩쓰는 자리에 들기 전에 다 열려 있고, 벗어나면 닫힌다. wall = 길에서 벽을 넘는 곳(m)
  #swing(map, g) {
    if (g.k < 0) return g;
    const N = 90, xz = (s) => { const p = g.c.getPointAt(s); return [(p.x - this.x) * this.m, p.z]; }; let a = -1, b = 0;
    for (let i = 0; i <= N; i++) { const [x] = xz(i / N); if (g.out ? x > GATE.wall : x < GATE.wall) g.wall = (i + 0.5) / N * g.len; } g.wall ??= g.out ? 0 : GATE.wall - xz(0)[0];
    for (let i = 0; i <= N; i++) { const t = g.T * i / N, [x, z] = xz(clamp(g.run(t - g.wait) / g.len)); if (inSwing(x, z, g.k)) { if (a < 0) a = t || g.wait; b = t; } }
    if (g.out && a < OPEN && this.door(map, g.k, g.t0) < 1) { const w = OPEN - a; g.wait += w; g.T += w; a += w; b += w; }   // 문이 열리기를 기다렸다가 들어간다
    const t0 = g.t0 + Math.max(0, a - OPEN), a0 = this.door(map, g.k, t0), t1 = t0 + Math.max(0.01, OPEN * (1 - a0 / GATE.open)), was = this.gates[map][g.k];
    this.gates[map][g.k] = { a0, t0, t1, t2: Math.max(t1, g.t0 + b), was: was && { ...was, was: null } }; return g;
  }
  // 그 시각의 자리·방향·밝기(문 너머 어둠 속에서는 안 보인다). s = 걸어온 비율, door = 문이 있는 벽에서 떨어진 거리(m, 음수면 벽 너머)
  at(map, T) {
    let g = this.leg[map]; if (g.first && T < g.t0) g = g.first;
    if (g.stay) return { x: this.x + g.stay[0], z: g.stay[1], yaw: 0, shade: 1, s: 1, pos: g.pos, door: 9 };
    const t = T - g.t0, m = this.m, head = (s) => { const k = 0.35 / g.len, a = g.c.getPointAt(Math.max(0, s - k)), b = g.c.getPointAt(Math.min(1, s + k)); return Math.atan2(b.x - a.x, b.z - a.z); }, bend = g.k < 0 ? 0.45 : clamp((g.wall + 0.3) / g.len, 0.45, 0.62), face = (s) => { const h = head(s); return g.out ? wrap(h + m * PI) - m * PI : h * (1 - sm((s - bend) / Math.min(0.45, 1 - bend))); };
    const s = clamp(g.run(t - g.wait) / g.len), p = g.c.getPointAt(s), late = g.out ? 0.22 : 0, turn = late + (g.out ? 0.7 : 0.5); if (!g.fresh && t < turn && g.f0 === undefined) { g.f0 = face(0); g.spin = g.drift[2] - (face(clamp(g.run(0.02 - g.wait) / g.len)) - g.f0) / 0.02; }   // 몸은 길의 앞뒤 35cm를 보고 돈다: 모퉁이에서 홉 꺾이지 않는다
    const slow = t < 0.6 ? t * (1 - t / 0.6) ** 2 : 0;   // drift: 새 길과 맞지 않는 지금까지의 속도(걷던 것, 돌던 것). 걷다가 돌아설 때 한순간에 멈추지 않고 0.6초에 걸쳐 잦아든다
    const x = p.x + m * g.drift[0] * slow, z = p.z + g.drift[1] * slow;
    return { x, z, yaw: face(s) + (g.f0 === undefined ? 0 : (g.yaw - g.f0) * (1 - sm((t - late) / (turn - late))) + g.spin * slow), shade: 1 - sm((GATE.wall - 0.1 - (x - this.x) * m) / 0.55), s, pos: g.pos, out: !!g.out, age: t, door: g.k < 0 ? 9 : (s * g.len - g.wall) * (g.out ? -1 : 1) };
  }
}

// ── 타이틀의 방문: 오른쪽 문이 열리고 괴물이 문틀 뒤에서 고개만 내밀어 이쪽을 쳐다보다가 물러나고, 문이 닫힌다. 게임 규칙과는 무관한 그림이다
// t=0에 문고리가 돌기 시작한다. 문은 녹음의 삐걱임(0.9초 걸쇠가 풀림, 2.0~3.4초 길게)에 맞춰 열리고, CLOSE부터 같은 삐걱임으로 닫혀 SHUT에 '쿵' 한다(main.js). LEAD 그 전의 정적
// 카메라: EYE 타이틀 카메라의 [x, z], ZOOM 문 쪽으로 다가가는 배율, AT 그때 문이 놓이는 자리(화면 가운데 0 ~ 오른쪽 끝 1), look 다가간 정도(0~1)
const SWING = track([[0.88, 0], [1.02, 0.12], [1.7, 0.21], [2, 0.24], [3.4, 1.44], [3.8, 1.5], [8.3, 1.5], [8.9, 1.05], [9.6, 0.3], [9.8, 0], [9.9, -0.2]]);   // 문은 복도 쪽으로 열려, 이 카메라에서는 80도 넘게 열려야 틈이 보인다
export const VISIT = { LEAD: 1, CLOSE: 8.3, SHUT: 9.8, END: 12.6, EYE: [-0.4, 2.4], ZOOM: 1.6, AT: 0.37, door: (t) => Math.max(0, SWING(t)), look: track([[0.2, 0], [4.4, 1], [8.6, 1], [12.4, 0]]) };

// ── 장면마다의 길(at)과 자세(pose). t = 그 장면이 시작된 뒤 지난 초. 규칙의 시각(CFG)과 맞물린 값은 그 옆에 적었다
// P: crouch 허리를 낮춘 깊이(m) · pitch·yaw·roll 몸통 기울기(rad) · back 방망이를 어깨 위로 메어 올린 정도 · reach 빈손을 뻗은 정도 · fist 빈손을 들어 문에 올린 정도 · tap 문을 치는 순간(1) · 그 밖은 lock(내려치기) 전용
const still = (x, z, yaw) => () => ({ x, z, yaw }), ENTER = { L: [-0.8, -2.75], R: [2.4, -3.2] };   // ENTER: 사물함에서 보이기 직전의 자리(문을 열고 들어오는 처음 0.5초는 시야 밖이다)
export const ACTS = {
  // 복도. look = 문 앞에서 CCTV를 올려다본다(문고리가 돌 때도 자세가 같다: CCTV는 숨을 순간을 알려 주지 않는다). bow = 문구멍에서 손잡이를 잡으려 숙인 뒤 지난 초
  hall: (hall, map) => ({ at: (T) => hall.at(map, T), pose(P, T, o) {
    const h = hall.at(map, T), u = h.door; P.slim = 1;   // 폭 1.1m 복도: 팔을 몸에 붙이고, 몸통이 비틀려도 방망이는 앞을 향한다(벽에 파묻히지 않게)
    if (u < 2) { // 옆 철문은 괴물의 키보다 낮고 어깨만큼 좁다: 고개를 숙이고, 방망이를 세워 들고, 빈 팔을 몸에 붙인 채 지나간다
      const duck = 1 - sm(h.out ? (u - 0.45) / 0.6 : (u - 0.15) / 0.55); P.crouch = 0.17 * duck; P.pitch = 0.2 * duck; P.carry = 1 - sm((u - 0.3) / 0.8);
    }
    if (h.out) P.carry = Math.max(P.carry, sm(h.age / 0.25));   // 떠날 때는 돌아서면서부터 세워 든다: 앞으로 뻗은 채 돌면 벽을 긁는다
    const k = h.pos === 3 && !h.out ? sm((h.s - 0.8) / 0.2) : 0; P.tap = k * (o.tap || 0);   // 문 앞에 섰다(k). 노크 소리가 날 때마다 몸이 문 쪽으로 들썩인다(tap)
    if (map === 'tv') { P.pitch -= 0.3 * k; P.fist = k; }   // 카메라를 올려다보며 빈손을 문에 올려 두고 그 손으로 친다. 노크가 멈춘 뒤에도 손은 그대로다: 숨을 순간을 알려 주지 않는다
    else if (o.bow >= 0) { const k = sm(o.bow / 0.38); P.crouch = 0.45 * k; P.pitch = 0.12 * k; }
  } }),
  // 습격: 문을 박차고 들어와(BURST 0.9초) 그대로 달려들어 덮친다. 의자와 앞 탁자 사이로 돌아 들어온다. 점프스케어는 이 길의 0.9초 뒤부터다
  charge: (side) => {
    const m = Math.sign(DOOR_X[side]), X = track([[0.1, 3], [0.42, 2.93], [0.72, 2.5], [0.95, 1.75], [1.2, 0.75], [1.45, 0.12], [1.65, 0]]), Z = track([[0, -4.78], [0.08, -4.8], [0.42, -3.65], [0.72, -2.45], [0.95, -1.72], [1.2, -1.08], [1.45, -0.48], [1.68, -0.3]]);
    return { at: (t) => { const x = m * X(t), z = Z(t); return { x, z: z + lunge(t - CFG.MON.BURST), yaw: Math.atan2(-x, HOME_Z - z) * sm((t - 0.2) / 0.4) }; }, scale: (t) => 1 + 0.4 * sm((t - 0.75) / 0.75),
      pose(P, t, o) { P.crouch = 0.05 + 0.165 * sm((t - 0.8) / 0.6); if (o.jumpT >= 0) strike(P, o.jumpT, 1.25, 1); else { P.pitch = 0.1; P.free = -0.5 * sm(t / 0.3); } } };
  },
  // 타이틀의 방문(VISIT): 문틀 뒤에 서 있다가 한 걸음 다가와 고개를 기울여 내민다. 한쪽 눈 → 멈춤 → 두 눈 → 빤히 → 물러난다. 몸은 끝까지 벽 뒤에 남는다
  visit: () => {
    const X = track([[2.6, 2.74], [3.7, 2.75], [7.3, 2.75], [8.2, 2.74]]), Z = track([[2.6, -5.3], [3.7, -4.66], [7.3, -4.66], [8.2, -5.3]]);
    const LEAN = track([[3.1, 0], [3.8, 0.16], [4.5, 0.18], [5.1, 0.47], [7.1, 0.47], [7.5, 0]]);   // 몸통을 기울인 각도(rad). 가만히 서서 흔들리는 폭(±0.075)을 빼도 두 눈이 문틀 밖에 있다
    return { at: (t) => { const x = X(t), z = Z(t); return { x, z, yaw: Math.atan2(VISIT.EYE[0] - x, VISIT.EYE[1] - z) }; }, pose(P, t) { const k = LEAN(t); P.slim = P.back = 1; P.roll = -k; P.pitch = 0.25 * k; } };
  },
  // 은신: 못 찾고 지나간다. 문으로 들어와 사물함 앞을 가로지르며 한 번 이쪽을 돌아보고, 시야 밖에서 서성이며 뒤진다(발소리는 그 발에 맞는다)
  pass: (side) => {
    const s = Math.sign(DOOR_X[side]), d = -s, h = d * PI / 2, X = track([[0, ENTER[side][0]], [0.5, LOCKER_X + s * 1.05], [2.1, LOCKER_X - s * 1.15], [2.9, LOCKER_X - s * 1.9], [4.2, LOCKER_X - s * 2.5], [5.5, LOCKER_X - s * 1.9], [6.8, LOCKER_X - s * 2.5], [8.1, LOCKER_X - s * 1.9]]), Z = track([[0, ENTER[side][1]], [0.5, -2.32], [1.3, -2.18], [2.1, -2.3], [2.9, -2.4], [4.2, -2.3], [5.5, -2.45], [6.8, -2.3], [8.1, -2.4]]);
    const Y = track([[0, side === 'L' ? h * 0.8 : -0.1], [0.6, h * 0.95], [0.8, h], [3.9, h], [4.6, h + d * PI], [5.2, h + d * PI], [5.9, h + d * 2 * PI], [6.5, h + d * 2 * PI], [7.2, h + d * 3 * PI]]);
    return { at: (t) => ({ x: X(t), z: Z(t), yaw: Y(t) }), pose(P, t) { P.yaw = d * 0.72 * hump(t, 0.72, 1.12, 1.35, 1.85); P.pitch = 0.05 + 0.15 * sm(t - 3); } };
  },
  // 은신: 들여다본다. 사물함 앞에 와서 돌아서고 → 허리를 낮춰 틈에 눈을 대고(at. 나무가 우두둑 굽는 소리 sfx.lean과 함께 0.75초 동안) → 떼고(end) → 반대편으로 간다. 발은 아래 틈에 계속 보인다
  gaze: (side, { at, end }) => {
    const s = Math.sign(DOOR_X[side]), d = -s, h = d * PI / 2, len = end - at, half = len > 2.8 ? 0.17 : 0;   // half: 오래 볼 때는 반 걸음 물러났다가 다시 붙는다(가는 척)
    const X = track([[0, ENTER[side][0]], [0.5, LOCKER_X + s * 1.05], [1.2, LOCKER_X], [end + 0.2, LOCKER_X], [end + 1.1, LOCKER_X - s * 1.15], [end + 1.7, LOCKER_X - s * 1.9]]);
    const Z = track([[0, ENTER[side][1]], [0.5, -2.34], [1.2, -2.6], [Math.max(1.25, at - 0.75), -2.62], [at, -2.84], [at + len * 0.4, -2.84], [at + len * 0.52, -2.84 + half], [at + len * 0.64, -2.84 + half], [at + len * 0.8, -2.84], [end, -2.84], [end + 0.35, -2.62], [end + 1.1, -2.3]]);
    const Y = track([[0, side === 'L' ? h * 0.8 : -0.1], [0.6, h * 0.95], [0.85, h], [1.4, h * 2], [end + 0.05, h * 2], [end + 0.55, h]]);
    return { at: (t) => ({ x: X(t), z: Z(t), yaw: Y(t) }), pose(P, t) { const k = hump(t, at - 0.75, at, end, end + 0.32); P.crouch = 0.33 * k; P.pitch = 0.05 + 0.15 * k; P.back = hump(t, 0.35, 1.15, end + 0.15, end + 1.05); P.roll = 0.09 * Math.sin((t - at) * 0.9) * k; } };
  },
  // 들켰다: 문에서 사물함 앞까지 곧장(HUNT 1.8초). 끝에서 빈손을 문손잡이로 뻗는다
  hunt: (side) => {
    const x0 = DOOR_X[side] * 0.8, h = side === 'L' ? PI / 2 : -PI / 2, X = track([[0, x0], [0.35, lerp(x0, LOCKER_X, side === 'L' ? 0.2 : 0.12)], [1.25, lerp(x0, LOCKER_X, 0.86)], [1.72, LOCKER_X]]), Z = track([[0, -3.2], [0.5, -2.75], [1.1, -2.5], [1.72, -2.75]]), Y = track([[0, h * 0.7], [0.4, h], [0.9, h * 1.1], [1.65, h * 2]]);
    return { at: (t) => ({ x: X(t), z: Z(t), yaw: Y(t) }), pose(P, t) { P.pitch = 0.1; P.back = sm((t - 0.05) / 0.85); P.reach = sm((t - 1.4) / 0.38); } };
  },
  // 사물함 문이 벌컥 열렸다(LOCKER_BURST 0.8초): 문을 잡아챈 팔이 돌아가고, 고개를 기울여 내려다본다
  locker: (h) => ({ at: still(LOCKER_X, -2.75, h * 2), pose(P, t) { P.back = 1; P.reach = 1 - sm(t / 0.22); P.pull = hump(t, 0, 0.14, 0.2, 0.6); P.pitch = 0.05 + 0.1 * sm((t - 0.15) / 0.5); P.roll = 0.16 * sm((t - 0.2) / 0.45); } }),
  lockerJump: (h) => { const Z = track([[0, -2.75], [0.4, -2.45], [0.9, -2.48], [1.2, -2.6]]); return { at: (t) => ({ x: LOCKER_X, z: Z(t) - lunge(t) * 0.6, yaw: h * 2 }), scale: (t) => 1 + 0.1 * sm(t / 0.4), pose(P, t) { P.crouch = 0.27 * sm(t / 0.45); strike(P, t, 1.7, 0.55); } }; },
};

// 방망이로 세 번 내려친다. 맞는 순간(HITS)은 소리·암전(main.js)과 맞물려 있어 바꾸지 않는다. 치켜들어 몸을 젖히고 → 허리를 접으며 내려치고 → 튕겨 올라 다시 치켜든다
export const HITS = [1.15, 1.8, 2.45];
const swing = (up, hit, end, from = up, last = end) => track([[0, from], [0.42, lerp(from, up, 0.92)], [0.93, up], [1.15, hit], [1.23, end], [1.29, end], [1.55, up], [1.62, up], [1.8, hit], [1.88, end], [1.94, end], [2.2, up], [2.27, up], [2.45, hit], [2.55, end], [3.3, last]]);
const S_ARM = swing(-2.5, -1.56, -1.38, -0.3), S_ELBOW = swing(0.8, 0.16, 0.04, 0.35, 0.12), S_OUT = swing(1, 0.12, 0, 0.2), S_GRIP = swing(0.28, -0.42, -0.6, -0.6, -0.75), S_PITCH = swing(-0.16, 0.13, 0.22, 0.12, 0.3), S_YAW = swing(0.24, -0.12, -0.22, 0), S_FREE = swing(-1.45, -1.05, -0.95, -0.6, -0.7), S_LUNGE = swing(0, 0.09, 0.13, 0, 0.16);
const lunge = (j) => S_LUNGE(j);
// inward: 얼굴이 가까울수록 방망이를 더 안쪽으로 모아야 화면 가운데를 지난다. lean: 몸을 접는 정도
function strike(P, j, inward, lean) {
  P.lock = true; P.bat = S_ARM(j); P.elbow = S_ELBOW(j); P.out = lerp(0.62 - inward, 0.62, S_OUT(j)); P.grip = S_GRIP(j);
  P.pitch = S_PITCH(j) * (S_PITCH(j) > 0 ? lean : 1); P.yaw = S_YAW(j); P.free = S_FREE(j) - Math.sin(j * 9) * 0.05; P.freeElbow = 0.22; P.freeOut = 0.2; P.roll = -0.05 * S_YAW(j) / 0.24;
}

// ── 걸음
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const L1 = dist3(REST.hip, REST.knee), L2 = dist3(REST.knee, REST.ankle), LEG = (L1 + L2) * 0.998, SOFT = (L1 + L2) * 0.965, REACH = (L1 + L2) * 0.985, SPLAY = Math.atan2(0.025, 0.07);   // 무릎은 살짝 바깥을 본다
const STANCE = 0.13, ANK = 0.09, BALL = 0.13, STRIDE = 0.45;           // 두 발 간격의 절반(발자국 간격과 같다), 발목 높이, 발목에서 앞꿈치까지, 발이 몸보다 앞서거나 뒤처지는 거리의 한계
// 속도(m/s)에 맞는 걸음. st 딛고 있는 시간, sw 떠 있는 시간, h 딛은 발이 몸보다 앞서고 뒤처지는 거리
const gait = (v) => { const step = clamp(0.6 * Math.max(v, 0.2) ** -0.45, 0.25, 0.6), duty = clamp(0.66 - 0.07 * v, 0.36, 0.62); let st = 2 * step * duty, h = v * st / 2; if (h > STRIDE) { h = STRIDE; st = 2 * h / v; } return { st, sw: clamp(2 * step * (1 - duty), 0.3, 0.46), h, duty }; };
const bx = new V3(), by = new V3(), bz = new V3(), bm = new THREE.Matrix4();
const aim = (q, d, pole) => { by.copy(d).negate().normalize(); bx.crossVectors(by, pole).normalize(); bz.crossVectors(bx, by); return q.setFromRotationMatrix(bm.makeBasis(bx, by, bz)); };   // 뼈가 d로 뻗고 앞이 pole을 향하게
const poleAt = (v, yaw) => v.set(Math.sin(yaw), 0, Math.cos(yaw));
const CHAN = ['hx', 'hy', 'hz', 'hp', 'hyaw', 'hroll', 'tp', 'ty', 'tr', 'bat', 'elbow', 'out', 'grip', 'free', 'freeElbow', 'freeOut', 'wrist', 'wp', 'wm', 'vf'];

export class Motion {
  constructor(rig) {
    this.rig = rig; this.act = null; this.key = ''; this.t = 0; this.clock = 0; this.steps = 0; this.shade = 1; this.speed = 0;
    this.feet = [1, -1].map((s) => ({ s, x: 0, z: 0, yaw: 0, y: 0, k: 1, T: 0.4, lift: 0, fx: 0, fz: 0, fyaw: 0, tx: new Spring(), tz: new Spring(), tyaw: new Spring(), land: -9, roll: new Spring() }));
    this.off = { x: new Spring(), z: new Spring(), yaw: new Spring() }; this.c = Object.fromEntries(CHAN.map((k) => [k, new Spring()]));
    const inv = (a, b, pole) => aim(new THREE.Quaternion(), new V3(...b).sub(new V3(...a)), pole).invert();
    this.restQ = Object.fromEntries([1, -1].map((s) => { const at = (k) => [s * REST[k][0], REST[k][1], REST[k][2]], pole = poleAt(new V3(), s * SPLAY); return [s, [inv(at('hip'), at('knee'), pole), inv(at('knee'), at('ankle'), pole)]]; }));
    this.v = Array.from({ length: 6 }, () => new V3()); this.q = Array.from({ length: 6 }, () => new THREE.Quaternion()); this.e = new THREE.Euler();
  }
  // 이번 프레임의 장면을 그린다. key가 바뀌면 새 장면: 보이던 몸이면 지금 자세에서 이어 가고(어긋난 만큼은 잠깐에 걸쳐 지운다), cut이면 그 자리에서 새로 시작한다
  play(key, act, t, dt, o = {}, cut = false) {
    if (key !== this.key || cut) {
      const was = this.act; this.key = key; this.act = act;
      if (cut || !was) this.#settle(t, o);
      else { const a = act.at(t), b = this.root; for (const k of ['x', 'z', 'yaw']) { const f = this.off[k]; f.x = b[k] + b['v' + k] * dt - a[k]; if (k === 'yaw') f.x = wrap(f.x); f.v = 0; } }
      if (cut || !was) return this.#pose();
    }
    const n = Math.max(1, Math.ceil(dt / 0.021)), h = dt / n; for (let i = 1; i <= n; i++) this.#step(h, t - dt + h * i, o);
    this.#pose();
  }
  // 이미 하던 동작의 한가운데로 들어간다(화면을 막 켰을 때): 1.3초 전부터 미리 돌려 발과 팔의 자세를 맞춘다
  #settle(t, o) {
    for (const k in this.off) Object.assign(this.off[k], { x: 0, v: 0 }); for (const k in this.c) { const s = this.c[k]; s.x = s.v = s.o = s.ov = 0; s.hard = false; } this.c.hy.x = HIP; this.c.grip.x = -0.95; this.c.wp.x = this.c.wm.x = 1;
    const a = this.act.at(t - 1.3), sc = this.act.scale ? this.act.scale(t - 1.3) : 1; this.root = { ...a, vx: 0, vz: 0, vyaw: 0, sc };
    for (const f of this.feet) { const [x, z] = this.#home(a, f.s, sc); Object.assign(f, { x, z, yaw: a.yaw, y: 0, k: 1, land: this.clock - 9 }); f.roll.x = f.roll.v = 0; }
    for (let i = 1; i <= 78; i++) this.#step(1 / 60, t - 1.3 + i / 60, o); this.steps = 0;
  }
  #home(a, s, sc) { return [a.x + Math.cos(a.yaw) * s * STANCE * sc, a.z - Math.sin(a.yaw) * s * STANCE * sc]; }
  #pace(t) { const a = this.act.at(t - 0.02), b = this.act.at(t + 0.02); return Math.hypot(b.x - a.x, b.z - a.z) / 0.04; }
  // 발을 떼어 옮기기 시작한다. 닿는 때를 다른 발이 닿는 때와 반 걸음 어긋나게 맞춘다: 뛸 때도 두 발이 함께 떨어지지 않고 번갈아 디딘다
  #lift(f, q, g, v, dist) {
    const next = (q.k < 1 ? this.clock + (1 - q.k) * q.T : q.land) + (g.st + g.sw) / 2 - this.clock;
    f.k = 0; f.T = v > 0.35 && next > 0 ? clamp(next, g.sw * 0.7, g.sw * 1.25) : g.sw * clamp(1.1 - Math.max(0, dist - g.h) * 0.9, 0.6, 1); f.fx = f.x; f.fz = f.z; f.fyaw = f.yaw; f.lift = clamp(0.055 + 0.04 * v, 0.06, 0.2); f.fresh = true; this.lead = f.s;
  }

  #step(dt, t, o) {
    this.t = t; this.clock += dt;
    const act = this.act, c = this.c, a = act.at(t), sc = act.scale ? act.scale(t) : 1, r = this.root, P = { crouch: 0, pitch: 0, yaw: 0, roll: 0, back: 0, reach: 0, pull: 0, carry: 0, slim: 0, fist: 0, tap: 0 }; act.pose?.(P, t, o); this.shade = a.shade ?? 1; this.slim = P.slim; this.tap = P.tap; this.rap = P.tap * P.fist;
    const x = a.x + this.off.x.to(0, 1.6, 1, dt), z = a.z + this.off.z.to(0, 1.6, 1, dt), yaw = a.yaw + this.off.yaw.to(0, 1.6, 1, dt);
    Object.assign(r, { vx: (x - r.x) / dt, vz: (z - r.z) / dt, vyaw: (yaw - r.yaw) / dt, x, z, yaw, sc });
    const v = Math.hypot(r.vx, r.vz) / sc, g = gait(v), cos = Math.cos(yaw), sin = Math.sin(yaw), wob = this.clock; this.speed = v;
    // 발: 딛은 발은 그 자리에 있고, 몸이 h만큼 앞서가면 떼어 다음 자리로 옮긴다. 다음 자리는 길의 앞날을 보고 정해 몸이 그 발 위를 지나가게 한다
    const ahead = this.feet.map((f) => { const [hx, hz] = this.#home(r, f.s, sc); f.ex = (hx - f.x) / sc; f.ez = (hz - f.z) / sc; f.gap = Math.hypot(f.ex, f.ez); return v > 0.05 ? (f.ex * r.vx + f.ez * r.vz) / (v * sc) : 0; });
    for (const i of ahead[0] === ahead[1] ? (this.lead === 1 ? [1, 0] : [0, 1]) : ahead[0] > ahead[1] ? [0, 1] : [1, 0]) {
      const f = this.feet[i], q = this.feet[1 - i];
      if (f.k < 1) {
        f.k = Math.min(1, f.k + dt / f.T); const left = (1 - f.k) * f.T, a0 = act.at(t + left), to = act.at(t + left + gait(this.#pace(t + left) / sc).st / 2), ahd = Math.hypot(to.x - a0.x, to.z - a0.z) / sc, w = ahd > STRIDE ? STRIDE / ahd : 1, fade = Math.exp(-left * 9);   // 디딜 때의 몸에서 STRIDE보다 멀리 뻗지 않는다(막 달려 나갈 때 다리가 찢어져 주저앉지 않게)
        const ty = a0.yaw + clamp(wrap(to.yaw - a0.yaw), -0.7, 0.7), [hx, hz] = this.#home({ x: lerp(a0.x, to.x, w) + this.off.x.x * fade, z: lerp(a0.z, to.z, w) + this.off.z.x * fade, yaw: ty }, f.s, sc), goal = [hx, hz, (f.fresh ? f.yaw : f.tyaw.x) + wrap(ty + f.s * 0.05 - (f.fresh ? f.yaw : f.tyaw.x))];   // 몸보다 40도 넘게 앞서 비틀지 않는다
        [f.tx, f.tz, f.tyaw].forEach((q, j) => { if (f.fresh) { q.x = goal[j]; q.v = 0; } else q.to(goal[j], 4, 1, dt); }); f.fresh = false;   // 떠 있는 동안 갈 곳이 바뀌면 휘어 가며 옮긴다
        const e = sm(f.k); f.x = lerp(f.fx, f.tx.x, e); f.z = lerp(f.fz, f.tz.x, e); f.yaw = f.fyaw + (f.tyaw.x - f.fyaw) * e; f.y = f.lift * Math.sin(PI * f.k ** 0.85) ** 2;
        if (f.k === 1) { f.y = 0; f.land = this.clock; this.steps++; }
        continue;
      }
      const free = q.k >= 1 || g.duty < 0.5 && q.k > clamp(1 - (0.5 - g.duty) * 1.6, 0.5, 0.95) || f.gap > 0.62, together = Math.abs(ahead[i] - ahead[1 - i]) < 0.12;
      const need = v > 0.3 ? ahead[i] > (together ? 0.045 : g.h) || Math.abs(wrap(yaw - f.yaw)) > 0.8 : f.gap > 0.055 || Math.abs(wrap(yaw - f.yaw)) > 0.3;
      if (need && free) this.#lift(f, q, g, v, f.gap);
    }
    // 발이 몸에서 본 어디에 있는지 → 허리 높이, 좌우 무게, 팔 흔들림이 모두 여기서 나온다
    let top = 9; const walk = sm(v / 0.7), calm = 1 - walk, fwd = {}, lat = {};
    for (const f of this.feet) {
      const dx = f.x - x, dz = f.z - z; lat[f.s] = (cos * dx - sin * dz) / sc; fwd[f.s] = (sin * dx + cos * dz) / sc;
      const late = f.k >= 1 ? 0.75 * sm((-fwd[f.s] - 0.1) / Math.max(0.12, g.h * 0.8)) * walk : walk * lerp(0.15, 1, clamp(v / 1.2)) * (f.k < 0.3 ? lerp(0.6, 0.7, f.k / 0.3) : lerp(0.7, -0.26, sm((f.k - 0.3) / 0.45)));
      const th = f.roll.to(late, f.k >= 1 && late === 0 ? 5 : 7, 1, dt), p = th > 0 ? BALL : 0; f.ay = ANK * Math.cos(th) + p * Math.sin(th) + f.y / sc; f.az = p * (1 - Math.cos(th)) + ANK * Math.sin(th);
      const ly = wrap(f.yaw - yaw); f.lx = lat[f.s] + Math.sin(ly) * f.az; f.lz = fwd[f.s] + Math.cos(ly) * f.az; f.ly = ly;
      const d = Math.hypot(f.lx - c.hx.x - f.s * 0.12, f.lz - c.hz.x); top = Math.min(top, f.ay + Math.sqrt(Math.max(0.02, REACH * REACH - d * d)) - 0.02);
    }
    const w1 = c.wp.to(this.feet[0].k >= 1 ? 1 : 0, 3.4, 1, dt), w2 = c.wm.to(this.feet[1].k >= 1 ? 1 : 0, 3.4, 1, dt), lean = c.vf.to((r.vx * sin + r.vz * cos) / sc, 2.2, 1, dt), push = clamp(c.vf.v * 0.018, -0.12, 0.12), stride = fwd[1] - fwd[-1];
    const put = (k, goal, f, zeta) => (P.lock ? c[k].lock(goal, dt) : c[k].to(goal, f, zeta, dt));
    c.hx.to((w1 * lat[1] + w2 * lat[-1]) / Math.max(0.4, w1 + w2) * 0.5 * clamp(1.3 - 0.22 * v, 0.35, 1) + calm * (0.02 * Math.sin(wob * 0.9) + 0.01 * Math.sin(wob * 1.7 + 1)), 2.2, 0.9, dt);
    c.hz.to(-0.12 * P.crouch - 0.03 * walk, 2, 1, dt);
    const drop = 0.012 + calm * 0.006 * (1 + Math.sin(wob * 1.5)) + walk * 0.8 * (HIP - 0.07 - Math.sqrt(REACH * REACH - g.h * g.h)) + sm((v - 1.8) / 2) * 0.07 * (Math.max(w1, w2) - 0.6);   // 뛸 때는 디딜 때마다 가라앉았다가 튀어 오른다
    c.hy.to(Math.min(HIP - drop - P.crouch, Math.max(top, HIP - P.crouch - 0.2)), 4.2, 0.9, dt);   // 다리가 모자라면 주저앉는 대신 발이 끌린다(아주 급히 달려올 때)
    c.hyaw.to(clamp(stride * -0.3, -0.24, 0.24), 3.2, 1, dt); c.hroll.to((w1 - w2) * 0.05 * walk + calm * 0.02 * Math.sin(wob * 0.9 + 0.3), 2.6, 1, dt); c.hp.to(P.pitch * 0.35 + P.crouch * 0.25, 2.4, 1, dt);
    // 몸통: 걸으면 앞으로 기울고, 내딛는 반대쪽으로 비틀리고, 멈추면 앞으로 쏠렸다가 돌아온다
    put('tp', P.pitch + (P.lock ? 0 : clamp(lean * 0.045, -0.05, 0.2) + push + calm * 0.012 * Math.sin(wob * 1.5)), 1.9, 0.75);
    put('ty', P.yaw + (P.lock ? 0 : stride * 0.14 + calm * 0.035 * Math.sin(wob * 0.6)), 2.1, 0.85);
    put('tr', P.roll + (P.lock ? 0 : (w2 - w1) * 0.05 * walk + calm * (0.045 * Math.sin(wob * 1.1 + 0.8) + 0.03 * Math.sin(wob * 2.3))), 1.8, 0.8);
    // 팔: 같은 쪽 발이 앞이면 뒤로. 늘어진 무게가 있어 한 박자 늦고 멈춘 뒤에도 조금 흔들린다
    const f1 = 1.7 + 0.45 * v, hang = -0.7 * c.tp.x, sway = Math.sin(wob * 1.3) * 0.05 * calm, hold = P.back, r1 = P.reach, pull = P.pull, up = P.carry;
    if (P.lock) { put('bat', P.bat); put('elbow', P.elbow); put('out', P.out); put('grip', P.grip); put('free', P.free); put('freeElbow', P.freeElbow); put('freeOut', P.freeOut); put('wrist', 0.1); }
    else {
      const b = 0.8 * fwd[1] * (1 - hold * 0.8), q = 1.05 * fwd[-1] * (1 - hold * 0.5), run = clamp((v - 1.5) / 3);
      put('bat', lerp(lerp(b - sway + hang, -0.55, hold), 0.05 + 0.3 * b, up), f1, 0.6); put('elbow', lerp(lerp(0.1 + 0.3 * Math.max(0, -b) + 0.35 * run, 1.95, hold), 1.05, up), f1 * 1.2, 0.6); put('out', lerp(lerp(0.12 + 0.03 * walk - 0.13 * P.slim, 0.24, hold), 0.02, up), 2, 0.7); put('grip', lerp(lerp(-0.95 + 0.25 * b - 0.2 * run, -1.2, hold), -3.05 - (c.tp.x + c.bat.x - c.elbow.x), up), 1.6 + 0.3 * v, 0.5 + 0.3 * up);   // up: 방망이 끝을 위로 세운다
      put('free', (P.free || 0) + q * (1 - 0.6 * up) + sway + hang - 1.3 * r1 - 1.75 * P.fist + 0.7 * pull, f1 + 0.4 + 2 * (r1 + pull), 0.55); put('freeElbow', 0.12 + 0.55 * Math.max(0, -q) + 0.7 * run + 0.25 * r1 + 0.95 * P.fist + 0.8 * pull + 0.3 * up, f1 * 1.25, 0.6); put('freeOut', lerp(0.12 + 0.05 * walk + 0.1 * pull - 0.08 * P.slim, 0, up), 2, 0.7); put('wrist', 0.35 * q, 1.9, 0.45);
    }
  }

  // 계산한 자세를 뼈에 옮긴다
  #pose() {
    const { rig, c, root: r } = this, [H, A, D, K, pole, tmp] = this.v, [qh, qt, q1, q2, q3, qi] = this.q, E = this.e;
    rig.group.position.set(r.x, 0, r.z); rig.group.rotation.set(0, r.yaw, 0); rig.group.scale.setScalar(r.sc);
    rig.hips.position.set(c.hx.x, c.hy.x, c.hz.x); rig.hips.quaternion.copy(qh.setFromEuler(E.set(c.hp.x, c.hyaw.x, c.hroll.x, 'YXZ'))); qi.copy(qh).invert();
    rig.head.quaternion.copy(qi).multiply(qt.setFromEuler(E.set(c.tp.x + 0.07 * this.tap, c.ty.x, c.tr.x, 'YXZ')));   // 몸통의 기울기는 골반과 따로 정한다
    // 방망이 끝이 바닥을 뚫지 않게: 손이 낮거나 팔이 뒤로 가면 끝이 바닥에 닿은 채 눕는다. a: 세로에서 기운 각도(앞이 음수), low: 끝이 바닥에 닿는 각도
    const up = c.tp.x + c.bat.x - c.elbow.x, y = c.hy.x + 0.47 * Math.cos(c.tp.x) - 0.32 * Math.cos(c.tp.x + c.bat.x) - 0.33 * Math.cos(up), low = Math.acos(clamp((y - 0.05) / 1.1, -1, 1)), a = up + c.grip.x, over = a + low + 0.2;
    rig.arm[1].rotation.set(c.bat.x, -c.ty.x * this.slim, c.out.x); rig.fore[1].rotation.x = -c.elbow.x; rig.hand[1].rotation.x = c.grip.x - (over > 0 ? over - 0.2 * (1 - Math.exp(-over / 0.2)) : 0);
    rig.arm[-1].rotation.set(c.free.x + 0.22 * this.rap, 0, -c.freeOut.x); rig.fore[-1].rotation.x = -c.freeElbow.x + 0.45 * this.rap; rig.hand[-1].rotation.x = c.wrist.x;
    for (const f of this.feet) {   // 다리: 엉덩이와 발목 사이에 무릎을 끼워 맞춘다
      const s = f.s; H.set(s * 0.12, 0.02, 0).applyQuaternion(qh); H.x += c.hx.x; H.y += c.hy.x; H.z += c.hz.x; A.set(f.lx, f.ay, f.lz); D.subVectors(A, H); const far = D.length(), d = far < SOFT ? far : SOFT + (LEG - SOFT) * (1 - Math.exp((SOFT - far) / (LEG - SOFT))); D.divideScalar(far);   // 다 펴지기 직전에는 느리게 펴서 무릎이 튀지 않는다
      poleAt(pole, Math.sin(f.ly) * 0.6 + s * SPLAY); pole.addScaledVector(D, -pole.dot(D)).normalize(); const u = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - u * u));
      K.copy(H).addScaledVector(D, u).addScaledVector(pole, h); aim(q1, tmp.subVectors(K, H), pole).multiply(this.restQ[s][0]); aim(q2, tmp.copy(H).addScaledVector(D, d).sub(K), pole).multiply(this.restQ[s][1]);
      rig.thigh[s].quaternion.copy(qi).multiply(q1); rig.shin[s].quaternion.copy(q3.copy(q1).invert()).multiply(q2); rig.foot[s].quaternion.copy(q3.copy(q2).invert()).multiply(q1.setFromEuler(E.set(f.roll.x, f.ly, 0, 'YXZ')));
    }
  }
}
