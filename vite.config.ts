import { defineConfig } from 'vite';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [],
  test: {
    // Use jsdom so we get a `document`, `window`, etc.
    environment: 'jsdom',
    include: ['test/**/*.test.ts'],
    globals: true,
  },
});
