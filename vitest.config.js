import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./client/src', import.meta.url)),
      '@uno/shared': fileURLToPath(new URL('./shared/src/index.js', import.meta.url)),
      three: fileURLToPath(new URL('./client/node_modules/three', import.meta.url))
    }
  },
  test: {
    include: ['tests/**/*.test.js'],
    passWithNoTests: true,
    env: {
      DATABASE_URL: ''
    }
  }
});
