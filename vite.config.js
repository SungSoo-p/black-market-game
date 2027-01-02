// BLACK MARKET: 괴물의 비밀
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// 링크 미리보기(og:)의 주소. Netlify는 빌드할 때 자기 주소를 URL로 알려 준다
const SITE = process.env.NETLIFY && process.env.URL ? process.env.URL.replace(/\/*$/, '/') : 'https://sungsoo-p.github.io/black-market-game/';
export default defineConfig({ plugins: [{ name: 'site', transformIndexHtml: (html) => html.replaceAll('__SITE__', SITE) }, viteSingleFile()], build: { target: 'es2020', chunkSizeWarningLimit: 1200 } });
