import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/portfolio/prime-race/',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  test: {
    testTimeout: 120000,
  },
});
