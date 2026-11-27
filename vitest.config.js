import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@uno/shared': fileURLToPath(new URL('./shared/src/index.js', import.meta.url))
    }
  },
  test: {
    include: ['tests/**/*.test.js'],
    passWithNoTests: true
  }
});
