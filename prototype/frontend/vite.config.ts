import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  // `npm run dev` proxies /api to a running Hatch stack. Default: the local Compose stack's Nginx
  // (http://localhost:8081 on this machine; set VITE_API_PROXY=http://localhost:8080 elsewhere). Nginx strips
  // /api itself, so the path is passed through unchanged. For a bare backend on :8000 use
  // VITE_API_PROXY=http://localhost:8000 VITE_API_PROXY_STRIP=true.
  // loadEnv also picks up VITE_* variables from the shell environment
  const env = loadEnv(mode, ".", "VITE_");
  const target = env.VITE_API_PROXY || "http://localhost:8081";
  const strip = env.VITE_API_PROXY_STRIP === "true";
  return {
    plugins: [react(), tailwindcss()],
    build: {
      // Never inline assets (fonts, images) as data: URLs; everything is served by Nginx from 'self'
      assetsInlineLimit: 0,
      sourcemap: false,
    },
    server: {
      proxy: {
        "/api": {
          target,
          changeOrigin: true,
          ...(strip ? { rewrite: (p: string) => p.replace(/^\/api/, "") } : {}),
        },
      },
    },
  };
});
