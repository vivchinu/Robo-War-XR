import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// `npm run dev`        -> http://localhost:5199   (desktop, or Quest over USB with adb reverse)
// `npm run dev:quest`  -> https://<your-pc-ip>:5199 (Quest over Wi-Fi; WebXR requires HTTPS)
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'quest' ? [basicSsl()] : [],
  server: { port: 5199, strictPort: true },
  preview: { port: 4199, strictPort: true },
  build: { target: 'esnext', chunkSizeWarningLimit: 2000 },
}));
