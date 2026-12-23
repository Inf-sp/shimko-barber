import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { content } from './tools/content.ts';

// Обычная сборка - для GitHub Pages. `--mode single` кладёт всё в один dist/index.html.
export default defineConfig(({ mode }) => ({
  base: './',
  assetsInclude: ['**/*.bin'],
  plugins: [content(), ...(mode === 'single' ? [viteSingleFile()] : [])],
  build: { target: 'baseline-widely-available' },
}));
