import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const corsOrigins = (env.VITE_CORS_ORIGINS || 'http://localhost:3000,http://localhost:4173,http://localhost:5173,http://localhost:8080,http://127.0.0.1:3000,http://127.0.0.1:4173,http://127.0.0.1:5173,http://127.0.0.1:8080')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  return {
    plugins: [react(), tailwindcss()],
    server: {
      cors: { origin: corsOrigins },
      proxy: {
        '/api': env.VITE_API_PROXY_TARGET || 'http://localhost:4000'
      }
    }
  };
});
