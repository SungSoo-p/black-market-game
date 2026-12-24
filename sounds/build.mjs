// 소리 모음 페이지 빌드: sounds/sounds.js(+ src/audio.js)를 한 파일로 묶어 dist/sounds.html을 만든다. npm run build가 vite build 다음에 부른다.
import { buildSync } from 'esbuild';
import { writeFileSync, mkdirSync } from 'node:fs';
const r = buildSync({ entryPoints: ['sounds/sounds.js'], bundle: true, format: 'iife', minify: true, target: 'es2020', write: false });
const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const HEAD = '<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>BLACK MARKET 소리 모음</title><style>\nbody{background:#080C10;color:#d7e0e6;font-family:system-ui,sans-serif;margin:0;padding:24px 32px}\nh1{font-size:20px;margin:0 0 4px}p{color:#8a98a2;margin:0 0 14px;font-size:13px}\n.vol{display:flex;gap:24px;margin-bottom:10px;font-size:13px;align-items:center}\nsection{margin:14px 0}h2{font-size:14px;color:#FFB000;margin:0 0 8px;border-bottom:1px solid #223;padding-bottom:4px}\nbutton{background:#111820;color:#e8eef2;border:1px solid #2a3a46;padding:8px 12px;margin:0 6px 6px 0;font-size:13px;cursor:pointer}\nbutton:hover{border-color:#00E676}button:active{background:#0a2a1a}\n</style></head><body><h1>BLACK MARKET 소리 모음 <a href="./" style="font-size:13px;color:#00E676;margin-left:12px">← 게임으로</a></h1><p>버튼을 누르면 게임 안 소리가 그대로 납니다(노크·문·비명·방망이·사물함·은신 발소리는 녹음 소리, 나머지는 코드로 합성). 배경음악은 다른 곡을 누르거나 정지로 끕니다. 음량 기본 70% = 게임 기본값.</p>\n<div class="vol"><label>효과음 <input id="fx" type="range" min="0" max="100" value="70"> <span id="fxv">70%</span></label><label>배경음악 <input id="bg" type="range" min="0" max="100" value="70"> <span id="bgv">70%</span></label></div>\n<p id="st" style="color:#FFB000"></p><div id="app"></div>';
mkdirSync('dist', { recursive: true });
writeFileSync('dist/sounds.html', HEAD + '<script>' + js + '</script>\n' + `<a href="https://www.mangomarket.ai.kr/service/black-market?ref=black-market&utm_source=badge&ref_user=USGHNqOVQbSRKdslk3SXHpiJGxA3&src=badge" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;gap:12px;padding:12px 16px;border-radius:14px;background:linear-gradient(135deg,#0B1120,#111C33);border:1px solid rgba(255,255,255,.14);box-shadow:0 14px 30px rgba(11,17,32,.35);text-decoration:none;font-family:Pretendard,-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Segoe UI',sans-serif">
  <img src="https://www.mangomarket.ai.kr/assets/img/bm/logo-mark-320.png?v=88" alt="" width="34" height="34" style="display:block;border-radius:10px">
  <span style="display:flex;flex-direction:column;line-height:1.25">
    <span style="font-size:9.5px;font-weight:800;letter-spacing:.16em;color:#8FB8FF">FEATURED ON</span>
    <span style="font-size:15px;font-weight:800;color:#F8FAFC;letter-spacing:-.02em">검은망고</span>
  </span>
  <span style="margin-left:2px;padding-left:12px;border-left:1px solid rgba(255,255,255,.16);font-size:11.5px;font-weight:700;color:#A9B8CE;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">BLACK MARKET: 괴물의 비밀</span>
</a>` + '\n</body></html>');
console.log('dist/sounds.html', Math.round((HEAD.length + js.length) / 1024) + 'KB');
