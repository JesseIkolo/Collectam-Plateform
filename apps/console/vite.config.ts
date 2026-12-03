/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";

// Console web : back-office et espaces professionnels. En développement, /api est relayé vers l'API locale.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3200,
    proxy: {
      "/api": {
        target: process.env.API_PROXY_TARGET || "http://localhost:5000",
        changeOrigin: true,
        // Vu de l'API, l'appel vient du relais et non d'un autre site : on retire l'en-tête Origin,
        // sinon il faudrait ajouter ce port à CORS_ORIGIN pour le seul développement.
        configure: (proxy) => proxy.on("proxyReq", (req) => req.removeHeader("origin")),
      },
      // Photos des signalements, servies par l'API.
      "/uploads": { target: process.env.API_PROXY_TARGET || "http://localhost:5000", changeOrigin: true },
    },
  },
  build: { outDir: "dist" },
  test: { environment: "jsdom", globals: true, setupFiles: ["./vitest.setup.ts"] },
});
