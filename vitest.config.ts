import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/test/setup.ts'],
    // Lets tests import CSS fixtures with ?raw (Vitest stubs CSS imports otherwise).
    css: true,
  },
});
