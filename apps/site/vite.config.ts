/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";

// En développement, /api est relayé vers l'API locale (server/, port 5000 par défaut).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    proxy: { "/api": { target: process.env.API_PROXY_TARGET || "http://localhost:5000", changeOrigin: true } },
  },
  build: { outDir: "dist" },
  test: { environment: "jsdom", globals: true, setupFiles: ["./vitest.setup.ts"] },
});
