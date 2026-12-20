import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

const lib = (name: string) => join(import.meta.dirname, '../../libs', name, 'src/index.ts');

// The tests run in Node and drive the Worker inside Miniflare, the local Workers runtime.
export default defineConfig({
  root: import.meta.dirname,
  resolve: { alias: { '@pkgeo/geo-core': lib('geo-core'), '@pkgeo/share': lib('share') } },
  test: { environment: 'node', include: ['test/**/*.test.ts'], testTimeout: 20000, hookTimeout: 30000 },
});
