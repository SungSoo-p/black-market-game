// BLACK MARKET: 괴물의 비밀
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
export default defineConfig({ plugins: [viteSingleFile()], build: { target: 'es2020', chunkSizeWarningLimit: 1200 } });
