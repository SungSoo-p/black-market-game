// 5×7 도트 글자: 비디오 기기 표시(vhs.js)와 거래 단말기의 숫자가 같은 글자를 쓴다. 외부 글꼴 없이 아래 표로 그림(svg)과 글꼴(TTF)을 만든다.
// 한 줄이 5비트(왼쪽이 큰 자리)
const DOT = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 14], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 17, 25, 21, 19, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  0: [14, 17, 17, 17, 17, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 6, 8, 16, 31], 3: [30, 1, 1, 14, 1, 1, 30], 4: [2, 6, 10, 18, 31, 2, 2], 5: [31, 16, 30, 1, 1, 17, 14], 6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8], 8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 2, 12],
  ':': [0, 4, 4, 0, 4, 4, 0], '/': [1, 1, 2, 4, 8, 16, 16], ',': [0, 0, 0, 0, 12, 4, 8], '.': [0, 0, 0, 0, 0, 12, 12], '+': [0, 4, 4, 31, 4, 4, 0], '-': [0, 0, 0, 31, 0, 0, 0], '−': [0, 0, 0, 31, 0, 0, 0], '%': [24, 25, 2, 4, 8, 19, 3],
  '(': [2, 4, 8, 8, 8, 4, 2], ')': [8, 4, 2, 2, 2, 4, 8], x: [0, 0, 17, 10, 4, 10, 17], '▶': [16, 24, 28, 30, 28, 24, 16], '◀': [1, 3, 7, 15, 7, 3, 1], '‖': [27, 27, 27, 27, 27, 27, 27], '■': [0, 31, 31, 31, 31, 31, 0], ' ': [],
};
// 이어진 점은 한 토막으로 묶는다: f(왼쪽, 줄, 길이)
function runs(ch, f) { DOT[ch].forEach((row, y) => { for (let x = 0; x < 5; x++) if (row >> (4 - x) & 1) { let n = 1; while (x + n < 5 && row >> (4 - x - n) & 1) n++; f(x, y, n); x += n; } }); }

// 글자를 도트 그림(svg)으로. 테이프처럼 붉은색과 푸른색이 좌우로 조금 어긋난다
export function dots(el, text) {
  let d = ''; [...text].forEach((ch, i) => runs(ch, (x, y, n) => { d += `M${i * 6 + x} ${y}h${n}v1h${-n}z`; }));
  el.innerHTML = `<svg viewBox="-1 -1 ${text.length * 6 + 1} 9" aria-hidden="true"><path d="${d}" fill="#000" opacity=".55" transform="translate(.6 .6)"/><path d="${d}" fill="#ff2a4a" opacity=".55" transform="translate(.4 0)"/><path d="${d}" fill="#20c8ff" opacity=".5" transform="translate(-.4 0)"/><path d="${d}" fill="currentColor"/></svg>`;
}

// 같은 글자를 글꼴 'Dot'으로: CSS와 차트(캔버스)에서 그대로 쓴다. 폭(0.55em)과 줄 높이를 원래 쓰던 Consolas에 맞춰 두어 글자가 바뀌어도 자리가 밀리지 않는다.
// 표에 없는 글자(한글 등)와 글꼴을 못 읽는 브라우저는 뒤에 적은 글꼴로 넘어간다
const PX = 100, EM = 1091, UP = 1004, DN = 274;
export function installDot() {
  const chars = Object.keys(DOT).sort((a, b) => a.charCodeAt(0) - b.charCodeAt(0)), n = chars.length + 1;   // 0번은 '없는 글자'
  const buf = (size, fill) => { const v = new DataView(new ArrayBuffer(size)); let p = 0; const w = { u8: (...a) => a.forEach((x) => v.setUint8(p++, x)), u16: (...a) => a.forEach((x) => { v.setUint16(p, x & 65535); p += 2; }), u32: (...a) => a.forEach((x) => { v.setUint32(p, x >>> 0); p += 4; }) }; fill(w); return v; };
  const glyphs = ['', ...chars].map((ch) => {
    const r = []; if (ch) runs(ch, (x, y, k) => r.push([x * PX, (6 - y) * PX, (x + k) * PX, (7 - y) * PX])); if (!r.length) return new Uint8Array(0);
    const c = r.length, size = 12 + 2 * c + 4 * c * 5, box = (i, f) => f(...r.map((q) => q[i])), xs = r.flatMap(([a, , b]) => [a, a, b, b]), ys = r.flatMap(([, a, , b]) => [a, b, b, a]);
    return new Uint8Array(buf(size + (-size & 3), (w) => { w.u16(c, box(0, Math.min), box(1, Math.min), box(2, Math.max), box(3, Math.max)); r.forEach((_, i) => w.u16(i * 4 + 3)); w.u16(0); w.u8(...xs.map(() => 1)); xs.forEach((x, i) => w.u16(x - (xs[i - 1] || 0))); ys.forEach((y, i) => w.u16(y - (ys[i - 1] || 0))); }).buffer);
  });
  const glyf = new Uint8Array(glyphs.reduce((a, g) => a + g.length, 0)), at = [0]; glyphs.forEach((g) => { glyf.set(g, at.at(-1)); at.push(at.at(-1) + g.length); });
  const names = [[1, 'Dot'], [2, 'Regular'], [4, 'Dot'], [6, 'Dot']], seg = n, pow = 2 ** Math.floor(Math.log2(seg)) * 2, code = chars.map((c) => c.charCodeAt(0));
  const tables = {
    'OS/2': buf(78, (w) => { w.u16(0, 600, 400, 5, 0, 650, 700, 0, 140, 650, 700, 0, 480, 50, 260, 0); w.u8(...Array(10).fill(0)); w.u32(1, 0, 0, 0); w.u8(66, 77, 66, 77); w.u16(64, code[0], code.at(-1), UP, -DN, 0, UP, DN); }),
    cmap: buf(28 + seg * 8, (w) => { w.u16(0, 1, 3, 1); w.u32(12); w.u16(4, 16 + seg * 8, 0, seg * 2, pow, Math.log2(pow / 2), seg * 2 - pow, ...code, 65535, 0, ...code, 65535, ...code.map((c, i) => i + 1 - c), 1, ...Array(seg).fill(0)); }),
    glyf: new DataView(glyf.buffer),
    head: buf(54, (w) => { w.u32(65536, 65536, 0, 0x5F0F3CF5); w.u16(3, EM); w.u32(0, 0, 0, 0); w.u16(0, 0, 500, 700, 0, 8, 2, 1, 0); }),
    hhea: buf(36, (w) => { w.u32(65536); w.u16(UP, -DN, 0, 600, 0, 100, 500, 1, 0, 0, 0, 0, 0, 0, 0, n); }),
    hmtx: buf(n * 4, (w) => glyphs.forEach((g) => w.u16(600, g.length ? new DataView(g.buffer).getInt16(2) : 0))),
    loca: buf(at.length * 4, (w) => w.u32(...at)),
    maxp: buf(32, (w) => { w.u32(65536); w.u16(n, 80, 20, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0); }),
    name: buf(6 + names.length * 12 + names.reduce((a, [, s]) => a + s.length * 2, 0), (w) => { let o = 0; w.u16(0, names.length, 6 + names.length * 12); for (const [id, s] of names) { w.u16(3, 1, 1033, id, s.length * 2, o); o += s.length * 2; } for (const [, s] of names) for (const c of s) w.u16(c.charCodeAt(0)); }),
    post: buf(32, (w) => { w.u32(0x30000, 0); w.u16(-100, 50); w.u32(1, 0, 0, 0, 0); }),
  };
  const tags = Object.keys(tables), size = (v) => v.byteLength + (-v.byteLength & 3), sum = (v) => { let s = 0; for (let i = 0; i < size(v); i++) s = (s + ((i < v.byteLength ? v.getUint8(i) : 0) << (24 - (i & 3) * 8))) >>> 0; return s; };
  const out = buf(12 + tags.length * 16 + tags.reduce((a, k) => a + size(tables[k]), 0), (w) => { w.u32(65536); w.u16(tags.length, 128, 3, tags.length * 16 - 128); let o = 12 + tags.length * 16; for (const k of tags) { w.u8(...[...k].map((c) => c.charCodeAt(0))); w.u32(sum(tables[k]), o, tables[k].byteLength); o += size(tables[k]); } for (const k of tags) { const v = tables[k]; for (let i = 0; i < size(v); i++) w.u8(i < v.byteLength ? v.getUint8(i) : 0); } });
  out.setUint32(out.getUint32(12 + tags.indexOf('head') * 16 + 8) + 8, 0xB1B0AFBA - sum(out));
  try { const f = new FontFace('Dot', out.buffer, { weight: '100 900' }); document.fonts.add(f); return f; } catch { return null; }
}
