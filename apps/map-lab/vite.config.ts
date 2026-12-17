import react from '@vitejs/plugin-react';
import { join } from 'node:path';
import { defineConfig } from 'vite';

const root = import.meta.dirname;
const lib = (name: string) => join(root, '../../libs', name, 'src/index.ts');

// The map lab is a development tool. It is never deployed.
export default defineConfig({
  root,
  cacheDir: '../../node_modules/.vite/apps/map-lab',
  // Generated map data and location lists are served straight from the data library.
  publicDir: '../../libs/data/assets',
  plugins: [react()],
  // Keep in step with "paths" in tsconfig.base.json.
  resolve: { alias: { '@pkgeo/data': lib('data'), '@pkgeo/map': lib('map') } },
  server: { port: 4200, host: 'localhost' },
  preview: { port: 4300, host: 'localhost' },
  build: { outDir: '../../dist/apps/map-lab', emptyOutDir: true },
});
