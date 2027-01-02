import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    // The repo already ships packed maps and models under dist.
    emptyOutDir: false,
    copyPublicDir: false,
  },
});
