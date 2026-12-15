import { defineConfig } from 'vite';

// Port 3000 is fixed: sign-in emails link back to it, and browser data is stored per address.
export default defineConfig({
  server:  { port: 3000, strictPort: true },
  preview: { port: 3000, strictPort: true }
});
