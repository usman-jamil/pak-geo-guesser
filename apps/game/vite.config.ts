import react from '@vitejs/plugin-react';
import { join } from 'node:path';
import { defineConfig } from 'vite';

const root = import.meta.dirname;
const lib = (name: string) => join(root, '../../libs', name, 'src/index.ts');

// The game is served from the site root (https://geo.logfn.io/).
export default defineConfig({
  root,
  base: '/',
  cacheDir: '../../node_modules/.vite/apps/game',
  // Generated map data and location lists are served straight from the data library.
  publicDir: '../../libs/data/assets',
  plugins: [react()],
  // Keep in step with "paths" in tsconfig.base.json.
  resolve: { alias: { '@pkgeo/data': lib('data'), '@pkgeo/map': lib('map'), '@pkgeo/geo-core': lib('geo-core'), '@pkgeo/share': lib('share') } },
  server: { port: 4201, host: 'localhost' },
  preview: { port: 4301, host: 'localhost' },
  build: { outDir: '../../dist/apps/game', emptyOutDir: true },
});
